# Going to production

LendLoop runs on one machine today. This is what I'd change before real neighbours used it, most important first.

## Before launch

- **Secrets:** keep them in a secret manager, such as AWS Secrets Manager or Doppler, with separate values per environment. Rotate the signing secrets on a schedule. To do that without dropped calls, let the receiver accept the old and new secret for a short time. `v1=` in the signature header leaves room for it.
- **Hosting:** cloud Convex, a hosted Next.js app and a Clerk production instance. n8n needs a public HTTPS address for its webhook only. Keep the editor behind a VPN or single sign-on.
- **n8n:** use queue mode with Postgres and Redis, so one crashed worker doesn't stop every workflow. Back up the database and `N8N_ENCRYPTION_KEY` separately, because each is useless without the other.
- **Email:** use Resend, which the n8n setup already supports, and set up SPF, DKIM and DMARC. Pass our idempotency key along, which would close the last gap for duplicate emails. n8n's email step can't send the header that needs, so those steps would call Resend's API instead.
- **Rate limits:** limit loan requests, new listings and sign-in syncs per person, and calls to the `/n8n/*` endpoints.
- **CI:** run the type check, lint, tests, build and a secret scan on every pull request, and block merging when one fails.

## Knowing when something breaks

- **Alerts:** page someone when an outbox row is marked `dead`, when a `failed` event is recorded, or when the morning reminder run doesn't happen at all. The error workflow can't report that last one.
- **Fewer repeats:** group alerts, since a long outage now sends one per attempt.
- **Error tracking:** Sentry for the app, and Datadog or similar for n8n and Convex logs. Remove names and email addresses before sending.
- **Audit log:** an append-only record of who did what for approvals, removals, role changes and Trusted Lender changes. Today only the result is stored.

## Growing

- Add paging to the tool, loan and admin lists, which stop at 100.
- Fetch overdue loans in pages. One call returns at most 1,000.
- Delete old automation events and sent outbox rows on a schedule.
- Let people delete their account and data, and handle Clerk's user-deleted webhook.

## If this handled health data

The same design would need more around it:

- **Agreements:** a signed BAA with every provider that touches patient data: hosting, database, sign-in, email, logs and error tracking. If one won't sign, it can't be used.
- **Data residency:** pin storage, backups and logs to the required region, n8n's included.
- **Encryption:** encrypt sensitive fields in the app before they're stored, with keys in a key management service.
- **Less in transit:** send n8n only an id and have it fetch the rest when needed, so past runs hold no patient data. Emails would say "you have a message" and link to the app.
- **Retention:** a written period for each kind of record, enforced by scheduled deletion, with legal holds.
- **Access:** log reads as well as changes, require multi-factor sign-in for staff, and review access regularly.
