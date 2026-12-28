import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";

const CLAIM_LIFETIME = 10 * 60_000;

/**
 * Everything n8n may claim. The key alone says what it is for, so n8n can't
 * send a loan or kind that disagrees with it.
 *
 *   request_notified:<loanId>
 */
async function parseKey(
  ctx: MutationCtx,
  key: string,
): Promise<{
  loanId: Id<"loans">;
  kind: Doc<"automationEvents">["kind"];
} | null> {
  const [prefix, rawLoanId, ...rest] = key.split(":");
  if (prefix !== "request_notified" || !rawLoanId || rest.length > 0) {
    return null;
  }
  const loanId = ctx.db.normalizeId("loans", rawLoanId);
  if (loanId === null || (await ctx.db.get("loans", loanId)) === null) {
    return null;
  }
  return { loanId, kind: "request_notified" };
}

const findEvent = (ctx: MutationCtx, key: string) =>
  ctx.db
    .query("automationEvents")
    .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", key))
    .unique();

/**
 * n8n asks here before it sends anything. One mutation is one transaction, so
 * two runs can't both be told "claimed".
 */
export const claim = internalMutation({
  args: { key: v.string() },
  returns: v.union(
    v.literal("claimed"),
    v.literal("in_progress"),
    v.literal("done"),
    v.literal("invalid"),
  ),
  handler: async (ctx, { key }) => {
    const target = await parseKey(ctx, key);
    if (target === null) return "invalid";
    const now = Date.now();
    const event = await findEvent(ctx, key);
    if (event === null) {
      await ctx.db.insert("automationEvents", {
        ...target,
        status: "claimed",
        claimedAt: now,
        idempotencyKey: key,
        createdAt: now,
      });
      return "claimed";
    }
    if (event.status === "done") return "done";
    if (now - (event.claimedAt ?? 0) <= CLAIM_LIFETIME) return "in_progress";
    await ctx.db.patch("automationEvents", event._id, { claimedAt: now });
    return "claimed";
  },
});

/** Marks a claimed key as sent. Safe to repeat. */
export const complete = internalMutation({
  args: { key: v.string() },
  returns: v.union(
    v.literal("done"),
    v.literal("not_claimed"),
    v.literal("invalid"),
  ),
  handler: async (ctx, { key }) => {
    if ((await parseKey(ctx, key)) === null) return "invalid";
    const event = await findEvent(ctx, key);
    if (event === null) return "not_claimed";
    if (event.status !== "done") {
      // createdAt becomes the time it was sent, which is what people see.
      await ctx.db.patch("automationEvents", event._id, {
        status: "done",
        createdAt: Date.now(),
      });
    }
    return "done";
  },
});
