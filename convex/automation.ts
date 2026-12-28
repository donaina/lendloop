import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { isCalendarDay, todayUtc } from "./lib/dates";
import { firstName } from "./lib/names";

const CLAIM_LIFETIME = 10 * 60_000;
const OVERDUE_LIMIT = 1000;
const DETAIL_LIMIT = 200;

const claimableKind = v.union(
  v.literal("request_notified"),
  v.literal("reminder_sent"),
);

/**
 * Everything n8n may claim. The key alone says what it is for, so n8n can't
 * send a loan or kind that disagrees with it.
 *
 *   request_notified:<loanId>
 *   reminder:<loanId>:<YYYY-MM-DD>
 */
async function parseKey(ctx: MutationCtx, key: string) {
  const [prefix, rawLoanId, day, ...rest] = key.split(":");
  if (rest.length > 0) return null;
  const kind =
    prefix === "request_notified" && day === undefined
      ? ("request_notified" as const)
      : prefix === "reminder" && day !== undefined && isCalendarDay(day)
        ? ("reminder_sent" as const)
        : null;
  const loanId = ctx.db.normalizeId("loans", rawLoanId ?? "");
  if (kind === null || loanId === null) return null;
  const loan = await ctx.db.get("loans", loanId);
  return loan === null ? null : { kind, loan };
}

/** False once the owner has answered, or the tool has come back. */
function stillNeeded(
  kind: "request_notified" | "reminder_sent",
  loan: Doc<"loans">,
) {
  return kind === "request_notified"
    ? loan.status === "requested"
    : loan.status === "active" && loan.endDate < todayUtc();
}

const findEvent = (ctx: MutationCtx, key: string) =>
  ctx.db
    .query("automationEvents")
    .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", key))
    .unique();

/**
 * n8n asks here before it sends anything. One mutation is one transaction, so
 * two runs can't both be told "claimed". "done" means there is nothing to
 * send: it already went out, or the loan has moved on.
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
    if (event?.status === "done") return "done";
    if (event && now - (event.claimedAt ?? 0) <= CLAIM_LIFETIME) {
      return "in_progress";
    }
    if (!stillNeeded(target.kind, target.loan)) return "done";
    if (event) {
      await ctx.db.patch("automationEvents", event._id, { claimedAt: now });
    } else {
      await ctx.db.insert("automationEvents", {
        loanId: target.loan._id,
        kind: target.kind,
        status: "claimed",
        claimedAt: now,
        idempotencyKey: key,
        createdAt: now,
      });
    }
    return "claimed";
  },
});

/** Marks a claimed key of the given kind as sent. Safe to repeat. */
export const complete = internalMutation({
  args: { key: v.string(), kind: claimableKind },
  returns: v.union(
    v.literal("done"),
    v.literal("not_claimed"),
    v.literal("invalid"),
  ),
  handler: async (ctx, { key, kind }) => {
    if ((await parseKey(ctx, key))?.kind !== kind) return "invalid";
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

/**
 * Records a failed n8n run under failed:<executionId>. Safe to repeat. A loan
 * that can't be matched is left out, because losing the failure is worse.
 */
export const recordFailure = internalMutation({
  args: { key: v.string(), loanId: v.string(), detail: v.string() },
  returns: v.union(v.literal("done"), v.literal("invalid")),
  handler: async (ctx, { key, loanId, detail }) => {
    if (!/^failed:[\w-]{1,64}$/.test(key)) return "invalid";
    if ((await findEvent(ctx, key)) !== null) return "done";
    const id = ctx.db.normalizeId("loans", loanId);
    const loan = id && (await ctx.db.get("loans", id));
    await ctx.db.insert("automationEvents", {
      ...(loan ? { loanId: loan._id } : {}),
      kind: "failed",
      status: "done",
      idempotencyKey: key,
      detail: detail.slice(0, DETAIL_LIMIT),
      createdAt: Date.now(),
    });
    return "done";
  },
});

/** Loans still out after their last day, with only what a reminder needs. */
export const overdue = internalQuery({
  args: { today: v.string() },
  returns: v.array(
    v.object({
      loanId: v.id("loans"),
      borrowerFirstName: v.string(),
      borrowerEmail: v.string(),
      toolName: v.string(),
      dueDate: v.string(),
    }),
  ),
  handler: async (ctx, { today }) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) =>
        q.eq("status", "active").lt("endDate", today),
      )
      .take(OVERDUE_LIMIT);
    if (loans.length === OVERDUE_LIMIT) {
      console.error(`Over ${OVERDUE_LIMIT} overdue loans: some are left out`);
    }
    const reminders = await Promise.all(
      loans.map(async (loan) => {
        const [borrower, tool] = await Promise.all([
          ctx.db.get("users", loan.borrowerId),
          ctx.db.get("tools", loan.toolId),
        ]);
        if (borrower === null || tool === null) {
          console.error(`Overdue loan ${loan._id} has no borrower or tool`);
          return null;
        }
        return {
          loanId: loan._id,
          borrowerFirstName: firstName(borrower),
          borrowerEmail: borrower.email,
          toolName: tool.name,
          dueDate: loan.endDate,
        };
      }),
    );
    return reminders.filter((reminder) => reminder !== null);
  },
});
