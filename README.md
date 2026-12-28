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

3. Start Convex on your machine. If you have no deployment yet, choose a local one, because cloud Convex can't reach n8n on localhost:

   ```bash
   npm run dev:convex
   ```

   The first run stops and asks for the Clerk domain. In a second terminal, set it (and optionally your admin email), then start Convex again if it exited:

   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<name>.clerk.accounts.dev
   npx convex env set ADMIN_EMAILS you@example.com
   ```

4. Put a key from `openssl rand -hex 32` in `N8N_ENCRYPTION_KEY`, then start n8n at http://localhost:5678:

   ```bash
   npm run n8n
   ```

5. Start the app at http://localhost:3000:

   ```bash
   npm run dev
   ```

## Checks

```bash
npm run typecheck
npm run test:once
npm run lint
```
