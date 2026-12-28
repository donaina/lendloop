# LendLoop

A neighbourhood tool-lending board. Borrow what you need. Lend what you don't.

Neighbours list tools and ask to borrow them for certain dates. The owner approves, hands the tool over and marks it returned. n8n emails owners about new requests and reminds borrowers when a tool is overdue.

Built with Next.js, Clerk, Convex and n8n.

![The public page, with available tools hanging on a pegboard](docs/screenshots/home.jpg)

| Tools | My requests |
| --- | --- |
| ![Tools with availability and Trusted Lender badges](docs/screenshots/tools.jpg) | ![Requests with their status and latest email](docs/screenshots/my-requests.jpg) |
| **Incoming requests** | **Admin** |
| ![Requests on your own tools, with approve and decline](docs/screenshots/incoming.jpg) | ![Lenders, listings and loans](docs/screenshots/admin.jpg) |

The screenshots use sample data.

**Contents:** [Local setup](#local-setup) | [Environment variables](#environment-variables) | [Architecture](#architecture) | [Security decisions](#security-decisions) | [What data goes where](#what-data-goes-where) | [Loan request emails](#how-a-loan-request-reaches-the-owner) | [Overdue reminders](#overdue-reminders) | [Failures](#when-a-workflow-fails) | [Testing](#testing) | [Known limits](#known-limits) | [Going to production](docs/production.md)

## Local setup

Needs Node 22.12+ and Docker.

1. Install packages and create your env file:

   ```bash
   npm install
   cp .env.example .env.local
   ```

2. In the [Clerk dashboard](https://dashboard.clerk.com), create an application, turn on the [Convex integration](https://dashboard.clerk.com/apps/setup/convex), and put both API keys in `.env.local`.

3. In `.env.local`, fill in `N8N_ENCRYPTION_KEY`, `N8N_OUTBOUND_SECRET` and `N8N_INBOUND_SECRET`. Use a different value from `openssl rand -hex 32` for each.

4. Create a Convex deployment on your machine. Choose a local one, because cloud Convex can't reach n8n on localhost:

   ```bash
   npm run dev:convex
   ```

   The first run stops because settings are missing. Set your Clerk domain, and optionally your admin email:

   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<name>.clerk.accounts.dev
   ```

   ```bash
   npx convex env set ADMIN_EMAILS you@example.com
   ```

   An admin email takes effect the next time that person opens the app, and only if Clerk has verified it. Removing it later doesn't remove the role. To do that:

   ```bash
   npx convex run users:setRole '{"clerkId":"<id>","role":"user"}'
   ```

5. With Docker running, set up n8n. This copies the signing secrets to Convex and n8n, then imports and publishes the workflows:

   ```bash
   npm run n8n:setup
   ```

   Run it again after changing a secret or a file in `n8n/`. It replaces edits made to those workflows in the n8n editor. To just start n8n later, use `npm run n8n`.

6. Start Convex again and leave it running:

   ```bash
   npm run dev:convex
   ```

7. In a second terminal, start the app at http://localhost:3000:

   ```bash
   npm run dev
   ```

| Where | What |
| --- | --- |
| http://localhost:3000 | LendLoop |
| http://localhost:5678 | n8n. The first visit asks you to create a local owner account |
| http://localhost:8025 | Mailpit, which catches every email n8n sends. Nothing leaves your machine |

**Different Convex address:** the workflows call `http://host.docker.internal:3211`. To use another one, set `N8N_CONVEX_SITE_URL` in `.env.local` and run the n8n setup again.

**Real emails:** Mailpit is the default. To send with [Resend](https://resend.com) instead, verify a domain there, set `RESEND_API_KEY`, `EMAIL_FROM` and `EMAIL_ALERTS_TO` in `.env.local`, and run the n8n setup again. The key is stored in n8n's encrypted credentials.

**Putting it online:** see [docs/deploy.md](docs/deploy.md).

## Environment variables

| Name | Where it's used | Secret | What it's for |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Next.js | No | Identifies your Clerk app |
| `CLERK_SECRET_KEY` | Next.js server | Yes | Lets the server check Clerk sessions |
| `CONVEX_DEPLOYMENT` | Convex CLI | No | Which deployment to use. Written by `convex dev` |
| `NEXT_PUBLIC_CONVEX_URL` | Next.js | No | Convex address. Written by `convex dev` |
| `NEXT_PUBLIC_CONVEX_SITE_URL` | Next.js | No | Convex HTTP endpoints. Written by `convex dev` |
| `N8N_ENCRYPTION_KEY` | n8n | Yes | Encrypts the credentials n8n stores |
| `N8N_OUTBOUND_SECRET` | Convex, n8n | Yes | Signs calls from Convex to n8n |
| `N8N_INBOUND_SECRET` | Convex, n8n | Yes | Signs calls from n8n to Convex |
| `N8N_REQUEST_WEBHOOK_URL` | Convex | No | Where Convex sends new requests |
| `N8N_CONVEX_SITE_URL` | n8n setup | No | Optional. Where n8n finds Convex, if not on this machine |
| `RESEND_API_KEY` | n8n | Yes | Optional. Sends real emails instead of using Mailpit |
| `EMAIL_FROM` | n8n | No | Needed with Resend. The sender, on your verified domain |
| `EMAIL_ALERTS_TO` | n8n | No | Needed with Resend. Who hears about failed workflows |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex | No | Whose sign-in tokens Convex accepts |
| `ADMIN_EMAILS` | Convex | No | Optional. Verified emails that become admins |

All but the last two go in `.env.local`, which git ignores. Convex doesn't read that file: `npm run n8n:setup` copies the signing secrets and webhook address across, and you set the last two with `npx convex env set`.

## Architecture

```mermaid
flowchart LR
  browser[Browser] -->|signs in| clerk[Clerk]
  browser -->|queries and mutations with a Clerk token| convex[(Convex)]
  next[Next.js] -->|pages| browser
  convex -->|signed webhook, secret A| n8n[n8n]
  n8n -->|signed calls, secret B| convex
  n8n -->|email| mailpit[Mailpit]
```

| Folder | What's in it |
| --- | --- |
| `convex/` | Schema, access rules, loan steps, outbox and the HTTP endpoints for n8n |
| `src/` | Pages and components. They show data but never decide who may see it |
| `n8n/` | The workflows, exported without credentials |
| `scripts/setup-n8n.mjs` | Installs the workflows and copies the secrets |

A loan moves through one table of allowed steps, and anything else is refused:

```mermaid
stateDiagram-v2
  [*] --> requested
  requested --> approved
  requested --> declined
  requested --> cancelled
  approved --> active: picked up
  approved --> cancelled
  active --> returned
```

Two approved or active loans of the same tool can't overlap. That's checked when the owner approves, in the same transaction, so two approvals at once can't both succeed. Dates are UTC days and the last day counts.

## Security decisions

- **Convex decides access, not the UI.** Every function works out who is calling from the Clerk token. Owner, borrower and role are never accepted from the browser. `src/proxy.ts` only keeps signed-out visitors off the app pages.
- **Errors don't give records away.** "Doesn't exist", "was removed" and "isn't yours" get the same answer.
- **Admins can't be made from the browser.** The role comes from `ADMIN_EMAILS`, matched against verified emails only, or from a command that isn't callable by clients.
- **Calls between Convex and n8n are signed both ways.** The signature is an HMAC-SHA256 over the time, method, path and exact body, with a different secret for each direction. Calls more than 5 minutes old are refused.
- **Replaying a call does nothing new.** n8n has to claim a key in Convex before it sends an email, and a finished key can't be claimed again.
- **Local services stay local.** n8n and Mailpit only listen on `127.0.0.1`. For a hosted demo, a small gateway lets the internet reach n8n's one webhook and nothing else.

The access rule for every function is listed in [CLAUDE.md](CLAUDE.md#access-control).

## What data goes where

| Who sees it | What they get |
| --- | --- |
| Signed-out visitors | Names and categories of available tools |
| Signed-in neighbours | Also condition, description, status, and whether the lender is trusted. Not who the lender is |
| Tool owner | The borrower's first name and dates. No email address |
| Borrower | Their own requests: tool, dates and status |
| Admin | Full names on tools and loans. No email addresses |
| n8n, for a request | What the owner's email needs, and nothing else |
| n8n, for reminders | Loan id, borrower's first name and email, tool and due date |

n8n deletes past runs after 3 days, because they contain names and email addresses. Failed runs are recorded in Convex without the error message, for the same reason.

## How a loan request reaches the owner

1. `loans.request` saves the loan and a `webhookOutbox` row in one transaction.
2. A scheduled Convex action signs the row's payload and posts it to n8n.
3. n8n checks the signature, then claims `request_notified:<loanId>` from Convex. Only one run can hold a claim.
4. n8n emails the owner, tells Convex it's done, and only then answers with success.

If any step fails, Convex tries again after 1, 5, 25 and 125 minutes. After five attempts the row is marked `dead`. To list dead rows and send one again:

```bash
npx convex run outbox:listDead
```

```bash
npx convex run outbox:requeue '{"outboxId":"<id>"}'
```

Sometimes there is nothing left to send, because the owner answered the request before the email went out. n8n is told so and skips it.

**Known limit:** if n8n crashes after sending the email but before telling Convex, the owner can get one duplicate. The claim expires after 10 minutes, so a later attempt sends again. The alternative is risking no email at all.

## Overdue reminders

Each morning at 08:00 UTC, n8n asks Convex for loans past their last day and emails each borrower. The key `reminder:<loanId>:<date>` allows one reminder per loan per day, so the extra runs at 10:00 and 12:00 only send what the first run missed. Each reminder is its own n8n run, so one bad address doesn't stop the rest.

## When a workflow fails

The error workflow writes the workflow, node, run and loan to the container log, emails an alert, and records a `failed` event in Convex. The people on the loan see that an automatic email had a problem, but not the details. If the mail server is what broke, the log line and the Convex record still go through.

The workflow and node are also kept in Convex. The full error message stays in n8n, because it can contain an email address.

To see it happen, stop the mail server, request a tool in the app, then look at the log:

```bash
docker compose --env-file .env.local stop mailpit
```

```bash
docker compose --env-file .env.local logs n8n --since 5m
```

```bash
docker compose --env-file .env.local start mailpit
```

n8n doesn't run error workflows for runs you start by hand in the editor.

## Testing

```bash
npm run test:once
```

```bash
npm run typecheck
```

```bash
npm run lint
```

The tests run the real Convex functions in memory. Most cover what must not work: editing someone else's tool, approving your own request, reading another person's loans, calling admin functions as a normal user, skipping a loan step, and sending n8n calls with a bad signature, an old timestamp or a changed body.

The workflows themselves aren't covered by automated tests. I checked them by hand against the pinned n8n version: running the same reminders repeatedly, using a broken address, stopping the mail server, and killing n8n in the middle of a send.

## Known limits

- An owner or borrower can get one duplicate email if n8n crashes between sending it and saying so.
- Lists show at most 100 loans, and 100 tools per status. There's no paging yet.
- The admin page only lists lenders who have a tool on the board.
- The app doesn't share contact details, so neighbours have to arrange the handover themselves.
- There are no rate limits. [Going to production](docs/production.md) covers that and the rest of what a real launch needs.
