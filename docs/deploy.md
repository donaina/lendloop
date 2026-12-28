# Putting LendLoop online

This is a free setup for a demo, not for real neighbours. [production.md](production.md) covers what that would need.

| Part | Runs on |
| --- | --- |
| Next.js app | Vercel |
| Data and backend | Convex cloud |
| Sign-in | Clerk's development instance |
| n8n | Your computer, through a Cloudflare tunnel |

Emails only go out while your computer and the tunnel are on. Until then, Convex retries each request for about two and a half hours, then marks it `dead` so it can be [sent again](../README.md#how-a-loan-request-reaches-the-owner).

## 1. Convex

1. Sign in with `npx convex login`, and create a project in the [Convex dashboard](https://dashboard.convex.dev).
2. In its production deployment, set `CLERK_JWT_ISSUER_DOMAIN` and `ADMIN_EMAILS`.
3. Create a production deploy key and copy it for the next step.

## 2. Vercel

1. Import the GitHub repository.
2. Set the build command. It deploys the backend, then builds the app with the right Convex address:

   ```bash
   npx convex deploy --cmd 'npm run build'
   ```

3. Add `CONVEX_DEPLOY_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`, then deploy.

## 3. n8n and the tunnel

1. Start the tunnel, then find its `https://....trycloudflare.com` address in the log:

   ```bash
   npm run n8n:tunnel
   ```

   ```bash
   docker compose --env-file .env.local logs tunnel
   ```

2. Link this folder to the Convex project, so the setup knows which production deployment to use. In `.env.local`, set:
   - `N8N_REQUEST_WEBHOOK_URL` to the tunnel address followed by `/webhook/lendloop-request`
   - `N8N_CONVEX_SITE_URL` to the production `https://<name>.convex.site` address
   - the three Resend settings, if real people should get emails
3. Copy the settings to production and set up n8n:

   ```bash
   npm run n8n:setup -- --prod
   ```

The tunnel's address changes each time it restarts. When it does, repeat steps 2 and 3. An n8n serves one Convex deployment at a time, so clear `N8N_CONVEX_SITE_URL`, reset the webhook address and run the setup without `--prod` to go back to local.

To take the tunnel down:

```bash
docker compose --env-file .env.local --profile tunnel rm -sf gateway tunnel
```

## What to know about this demo

- **Anyone with the link can sign up** and list tools. There are no rate limits yet.
- **Clerk's development mode accepts test addresses.** An address containing `+clerk_test` signs in with a public code, so never put one in `ADMIN_EMAILS`.
- **Only n8n's webhook is public.** The gateway in `docker/Caddyfile` answers everything else with a 404, and n8n rejects unsigned calls.
