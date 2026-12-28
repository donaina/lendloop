import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    // Clerk Frontend API URL. Deploys fail if this is missing.
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    // Comma-separated. Only verified emails are matched.
    ADMIN_EMAILS: v.optional(v.string()),
  },
});

export default app;
