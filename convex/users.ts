import type { UserIdentity } from "convex/server";
import { v } from "convex/values";
import { env, internalMutation, mutation, query } from "./_generated/server";
import { getCurrentUser } from "./lib/auth";
import { appError } from "./lib/errors";
import { userRole } from "./lib/validators";

function isListedAdmin(identity: UserIdentity): boolean {
  // An unverified email proves nothing about who is signing in.
  if (identity.emailVerified !== true || !identity.email) return false;
  const adminEmails = (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return adminEmails.includes(identity.email.toLowerCase());
}

/**
 * Creates or updates the caller's own row from their Clerk identity. It takes
 * no arguments, so a client can't choose an id, email or role.
 */
export const syncCurrent = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) throw appError("NOT_SIGNED_IN");
    if (!identity.email) throw appError("PROFILE_INCOMPLETE");

    const profile = {
      email: identity.email,
      name: identity.name?.trim() || "Neighbour",
    };
    const isAdmin = isListedAdmin(identity);
    const existing = await getCurrentUser(ctx);

    if (existing === null) {
      await ctx.db.insert("users", {
        clerkId: identity.subject,
        ...profile,
        role: isAdmin ? "admin" : "user",
        trustedLender: false,
      });
      return null;
    }

    // Sync only ever promotes. Use setRole to take the admin role away.
    const role = isAdmin ? "admin" : existing.role;
    if (
      existing.email !== profile.email ||
      existing.name !== profile.name ||
      existing.role !== role
    ) {
      await ctx.db.patch("users", existing._id, { ...profile, role });
    }
    return null;
  },
});

/** What the UI needs about the caller. Null when signed out or not synced. */
export const current = query({
  args: {},
  returns: v.union(v.null(), v.object({ name: v.string(), role: userRole })),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    return user && { name: user.name, role: user.role };
  },
});

/** Run from the CLI or dashboard only: npx convex run users:setRole '{...}' */
export const setRole = internalMutation({
  args: { clerkId: v.string(), role: userRole },
  returns: v.null(),
  handler: async (ctx, { clerkId, role }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", clerkId))
      .unique();
    if (user === null) throw new Error("No user with that clerkId");
    await ctx.db.patch("users", user._id, { role });
    return null;
  },
});
