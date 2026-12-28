# LendLoop

A neighbourhood tool-lending board. Borrow what you need. Lend what you don't.

Built with Next.js, Clerk, Convex and n8n. The full design is in [CLAUDE.md](CLAUDE.md).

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

**Different Convex address:** the workflows call `http://host.docker.internal:3211`. To use a tunnel or another host, change `CONVEX_SITE_URL` in `n8n/signed-convex-call.json` and run the setup again.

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

The error workflow writes the workflow, node, run and loan to the container log, emails an alert to Mailpit, and records a `failed` event in Convex. The people on the loan see that an automatic email had a problem, but not the details. If the mail server is what broke, the log line and the Convex record still go through.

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

## Checks

```bash
npm run typecheck
npm run test:once
npm run lint
```
