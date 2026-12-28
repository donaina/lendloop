import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    // Clerk Frontend API URL. Deploys fail if this is missing.
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    // Comma-separated. Only verified emails are matched.
    ADMIN_EMAILS: v.optional(v.string()),
    // The production URL of n8n's request-notification webhook.
    N8N_REQUEST_WEBHOOK_URL: v.string(),
    // Signs calls from Convex to n8n.
    N8N_OUTBOUND_SECRET: v.string(),
    // Checks calls from n8n to Convex.
    N8N_INBOUND_SECRET: v.string(),
  },
});

export default app;
