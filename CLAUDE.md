# LendLoop — Fluence take-home

Neighbourhood tool-lending board. Graded on: code structure, security-minded thinking, UX, n8n integration reliability, and documentation.

## Stack (fixed by the brief)
- Next.js (App Router) + TypeScript, Tailwind + shadcn/ui
- Clerk for auth (middleware protects `/app/*`; the file is `proxy.ts` on Next.js 16+, `middleware.ts` before)
- Convex for data and backend logic. Use a local Convex deployment in development: cloud Convex cannot reach n8n on localhost. n8n in Docker reaches Convex through `host.docker.internal`. A tunnel is the documented alternative.
- n8n self-hosted via `docker-compose.yml`
- Tests: Vitest + `convex-test`

## Non-negotiable rules
- Every access rule is enforced inside Convex functions. The UI may hide buttons but never decides access.
- Never take `ownerId`, `borrowerId` or `role` from client args. Derive them from the Clerk identity.
- Secrets only in env vars (`.env.local`, Convex env) and n8n credentials. Never in code, git history or exported workflow JSON. Keep `.env.example` up to date.
- Every Convex <-> n8n call is HMAC-signed, with a separate secret per direction.
- Write-backs from n8n are idempotent, and n8n claims the idempotency key before it sends anything.
- Nothing fails silently: retries, a dead state, and an n8n error workflow.
- Payloads and public queries carry only the fields they need.

## Data model (convex/schema.ts)
| Table | Key fields | Indexes |
| --- | --- | --- |
| users | clerkId, email, name, role ("user" or "admin"), trustedLender | by_clerkId |
| tools | ownerId, name, category (literal union), condition, description, status ("available", "on_loan", "removed"), createdAt | by_owner, by_status_category |
| loans | toolId, ownerId, borrowerId, startDate, endDate (ISO dates), status ("requested", "approved", "declined", "active", "returned", "cancelled"), decidedAt, returnedAt | by_tool_status, by_borrower, by_owner, by_status_endDate |
| automationEvents | loanId (optional: a workflow can fail before it reaches a loan), kind ("request_notified", "reminder_sent", "failed"), status ("claimed", "done"), claimedAt, idempotencyKey, detail, createdAt | by_idempotencyKey, by_loan |
| webhookOutbox | loanId, event, payload, attempts, nextAttemptAt, status ("pending", "sent", "dead"), lastError | by_status_nextAttemptAt |

- Users are synced from Clerk on first sign-in. Admins come from an `ADMIN_EMAILS` env var or an internal mutation, never from the client. Match `ADMIN_EMAILS` against verified emails only.
- Reject overlapping approved/active loans for the same tool inside the approve mutation.
- Loan status changes go through one allowed-transitions map; anything else throws:
  - requested -> approved, declined, cancelled
  - approved -> active, cancelled
  - active -> returned
- Date overlap with approved/active loans decides whether a tool can be booked. Tool `status` is for display: `markPickedUp` sets "on_loan", `markReturned` sets "available". An "on_loan" tool can still be requested for later dates.
- Removing a tool is a soft delete (status "removed"). Block it while a loan is approved or active; decline pending requests in the same mutation.
- Dates are UTC calendar days and `endDate` is inclusive. A loan is overdue when it is "active" and `endDate` is before today in UTC. An overdue tool is still out, so it blocks today as well.

## Access control
Helpers: `requireUser(ctx)` (Clerk identity -> users row, or throw) and `requireAdmin(ctx)`.

| Function | Caller | Check |
| --- | --- | --- |
| tools.listPublic (query) | anyone | returns only name + category of available tools |
| users.syncCurrent | signed-in | identity from Clerk; creates or updates only the caller's row |
| users.current (query) | anyone | caller's own name and role only; null when signed out or not synced |
| users.setRole (internal) | CLI or dashboard only | not callable from the client; sync never removes the admin role, so demote here |
| tools.list (query) | signed-in | status + condition + owner's trustedLender flag; no owner personal data |
| tools.listMine (query) | signed-in | only tools where ownerId is the caller |
| tools.create | signed-in | ownerId from identity |
| tools.update / tools.remove | owner (remove: or admin) | ownership or admin |
| loans.request | signed-in, not owner | tool not removed, valid dates (not in the past), no overlap, no pending request of their own for the same days |
| loans.approve / loans.decline | tool owner | status is "requested"; approve also rechecks overlap and rejects dates that have passed |
| loans.markPickedUp | tool owner | status is "approved", startDate reached, endDate not passed, tool is "available" |
| loans.markReturned | tool owner | status is "active" |
| loans.cancel | borrower, or tool owner once approved | borrower: "requested" or "approved"; owner: "approved" |
| loans.listMine (query) | signed-in | only loans where borrowerId is the caller; tool name, dates, status |
| loans.listIncoming (query) | signed-in | only loans where ownerId is the caller; borrower first name only, no email |
| loans.activity (query) | loan's borrower or owner | "done" and "failed" events: kind and time only, no raw error detail |
| admin.listAllLoans / admin.listTools (queries) | admin | requireAdmin; names but no emails |
| admin.setTrustedLender | admin | requireAdmin |
| outbox.listDead / outbox.requeue (internal) | CLI or dashboard only | not callable from the client; only dead rows can be requeued |
| HTTP /n8n/overdue, /n8n/claim, /n8n/reminder-status, /n8n/event | n8n | HMAC + timestamp, no user session |

Validate all args with `v` validators. Return generic errors that don't reveal whether a record exists. Throw them as `ConvexError`, because production Convex hides ordinary error messages from the client.

## n8n integration
Signature header: `X-LendLoop-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.METHOD.path.body">`. `path` includes any query string; `body` is the raw request body, empty for GET. Reject timestamps more than 5 minutes from now in either direction; compare in constant time.
- Convex HTTP actions have no Node `crypto`: verify with `crypto.subtle.verify`.
- n8n must verify the raw webhook body, not re-serialised JSON. Pin the n8n version and check how it exposes crypto and secrets to workflows.
- Secret A (`N8N_OUTBOUND_SECRET`): Convex -> n8n.
- Secret B (`N8N_INBOUND_SECRET`): n8n -> Convex.

The key alone tells Convex the loan and the kind of event, so `/n8n/claim`, `/n8n/reminder-status` and `/n8n/event` take only `{ "key" }`. A "failed" event also sends `workflow`, `node` and `loanId`.

Claim before send: n8n POSTs the key to `/n8n/claim`, and Convex answers from one atomic mutation:
- "claimed": the key is new, or an earlier claim is over 10 minutes old and not done. Send, then post back to mark it "done".
- "done": already sent, or no longer needed (the owner has answered, or the tool is back). Skip and return success.
- "in_progress": another run holds the claim. Don't send; return an error so the caller retries.

A crash between sending and marking "done" can still cause one duplicate after the claim expires. Accept this and say so in the README.

The sender schedules its next retry before each attempt, because Convex never reruns an action that dies.

Workflows (exported to `/n8n/*.json`, credentials stripped; `npm run n8n:setup` installs them). All calls to Convex go through one sub-workflow, `signed-convex-call.json`. Emails go to Mailpit, a local mail catcher, or through Resend when `RESEND_API_KEY`, `EMAIL_FROM` and `EMAIL_ALERTS_TO` are set:
1. **Request notification**: loan mutation writes a `webhookOutbox` row in the same transaction; a scheduled action signs and POSTs it, backoff 1/5/25/125 min between attempts, "dead" after 5 attempts. n8n verifies, claims `request_notified:<loanId>`, sends a mock notification (log/Discord/email), then posts to `/n8n/event`. It responds with success only once the event is recorded.
2. **Overdue reminders** (08:00 UTC, with catch-up runs at 10:00 and 12:00): signed GET `/n8n/overdue` returns `runDate` and, per loan, only loanId, borrower first name, borrower email, tool name, due date. Each loan runs in its own sub-workflow, `send-reminder.json`, so one failure doesn't stop the rest: claim `reminder:<loanId>:<runDate>`, send the reminder, then POST to `/n8n/reminder-status` to mark it "done".
3. **Error workflow**: set on both flows and `send-reminder.json`; logs workflow, node and execution id, alerts the mock channel, posts a "failed" event to Convex (key `failed:<executionId>`, `loanId` if known). Failing nodes route to a "Fail with loan id" node, which passes the loan in the error's metadata. Don't put it in the message: n8n rewrites messages that contain common error codes. It does not run for manual executions, so test it with active workflows.

## Pages
| Route | Who | Shows |
| --- | --- | --- |
| / | everyone | name, tagline "Borrow what you need. Lend what you don't.", available tools (name + category), Sign in button |
| /app/tools | signed-in | all tools, availability badge, category filter, request with date range |
| /app/my-listings | signed-in | own tools: add, edit, delete |
| /app/my-requests | signed-in | own requests, status, automation activity |
| /app/incoming | signed-in | requests on own tools: approve, decline, cancel approved, mark picked up, mark returned |
| /app/admin | admin | all loans, remove any listing, Trusted Lender toggle |

Bonus: activity line per loan ("Reminder sent 2 days ago"), Trusted Lender badge, empty states, toasts showing server errors.

## Build order
1. Foundation: `git init` and a `.gitignore` covering `.env.local` before any secret exists, then Next.js + Clerk + Convex, schema, user sync, auth helpers, docker-compose for n8n.
2. Core: tool CRUD, loan lifecycle + state machine, public query, convex-test negative cases (editing others' tools, self-approval, non-admin calling admin functions, reading someone else's loans, invalid transitions).
3. Integration: outbox + scheduled sender with HMAC and backoff, signed HTTP endpoints, request-notification workflow, claim endpoint, idempotent write-back.
4. Reminders + failure: overdue workflow, error workflow, failed-event path, activity line in UI. Test by stopping n8n mid-run and replaying a webhook.
5. Polish + docs: UI pass, admin page, README, production note, secrets check on exported JSON, fresh-clone setup test.

If time is short, cut UI polish first. Never cut signing, idempotency or the error workflow.

## Deliverables
- README: what it is + screenshots, local setup (incl. n8n), env var table, architecture, security decisions, data-minimisation decisions, testing.
- Short production note: secret manager + rotation, n8n queue mode + Postgres, audit logs, rate limits, real notification provider, alert on dead outbox rows, CI, Sentry/Datadog, healthcare extras (data residency, BAAs, field-level encryption, retention).

## Working style
- Work one build-order step at a time; stop for review after each.
- Write or update tests before the code that makes them pass.
- Run `npx tsc --noEmit` and tests before calling a step done.
- Small, descriptive commits.

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
