import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  mutation,
  type MutationCtx,
  query,
  type QueryCtx,
} from "./_generated/server";
import { requireUser } from "./lib/auth";
import { isCalendarDay, todayUtc } from "./lib/dates";
import { appError } from "./lib/errors";
import {
  assertDatesFree,
  assertNotRequested,
  assertTransition,
  moveLoan,
} from "./lib/loans";
import { firstName } from "./lib/names";
import { queueRequestNotification } from "./lib/outbox";
import { automationKind, loanStatus } from "./lib/validators";

const LIST_LIMIT = 100;

const loanSummary = v.object({
  _id: v.id("loans"),
  toolName: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  status: loanStatus,
});

/** The loan, if the caller is one of the two people on it. */
async function requireParty(ctx: QueryCtx, loanId: Id<"loans">) {
  const user = await requireUser(ctx);
  const loan = await ctx.db.get("loans", loanId);
  if (
    loan === null ||
    (loan.ownerId !== user._id && loan.borrowerId !== user._id)
  ) {
    throw appError("UNAVAILABLE");
  }
  return { loan, isOwner: loan.ownerId === user._id };
}

async function requireOwnedLoan(ctx: MutationCtx, loanId: Id<"loans">) {
  const { loan, isOwner } = await requireParty(ctx, loanId);
  if (!isOwner) throw appError("UNAVAILABLE");
  return loan;
}

async function summarise(ctx: QueryCtx, loan: Doc<"loans">) {
  const tool = await ctx.db.get("tools", loan.toolId);
  return {
    _id: loan._id,
    toolName: tool?.name ?? "Unknown tool",
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
  };
}

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  returns: v.id("loans"),
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get("tools", toolId);
    if (tool === null || tool.status === "removed") {
      throw appError("UNAVAILABLE");
    }
    if (tool.ownerId === user._id) throw appError("OWN_TOOL");
    if (
      !isCalendarDay(startDate) ||
      !isCalendarDay(endDate) ||
      startDate < todayUtc() ||
      endDate < startDate
    ) {
      throw appError("INVALID_DATES");
    }
    await assertDatesFree(ctx, toolId, { startDate, endDate });
    await assertNotRequested(ctx, toolId, user._id, { startDate, endDate });
    const loanId = await ctx.db.insert("loans", {
      toolId,
      ownerId: tool.ownerId,
      borrowerId: user._id,
      startDate,
      endDate,
      status: "requested",
    });
    const loan = (await ctx.db.get("loans", loanId))!;
    await queueRequestNotification(ctx, loan, tool, user);
    return loanId;
  },
});

export const approve = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await requireOwnedLoan(ctx, loanId);
    assertTransition(loan, "approved");
    if (loan.endDate < todayUtc()) throw appError("DATES_PASSED");
    // Checked again here: another request may have been approved since.
    await assertDatesFree(ctx, loan.toolId, loan);
    await moveLoan(ctx, loan, "approved");
    return null;
  },
});

export const decline = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await requireOwnedLoan(ctx, loanId);
    await moveLoan(ctx, loan, "declined");
    return null;
  },
});

export const markPickedUp = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await requireOwnedLoan(ctx, loanId);
    assertTransition(loan, "active");
    const today = todayUtc();
    if (today < loan.startDate) throw appError("TOO_EARLY");
    if (loan.endDate < today) throw appError("DATES_PASSED");
    const tool = await ctx.db.get("tools", loan.toolId);
    if (tool?.status !== "available") throw appError("TOOL_STILL_OUT");
    await moveLoan(ctx, loan, "active");
    await ctx.db.patch("tools", loan.toolId, { status: "on_loan" });
    return null;
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await requireOwnedLoan(ctx, loanId);
    await moveLoan(ctx, loan, "returned");
    await ctx.db.patch("tools", loan.toolId, { status: "available" });
    return null;
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const { loan, isOwner } = await requireParty(ctx, loanId);
    // Owners decline a request; they can only cancel once it's approved.
    if (isOwner && loan.status !== "approved") throw appError("STATUS_CHANGED");
    await moveLoan(ctx, loan, "cancelled");
    return null;
  },
});

export const listMine = query({
  args: {},
  returns: v.array(loanSummary),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(loans.map((loan) => summarise(ctx, loan)));
  },
});

export const listIncoming = query({
  args: {},
  returns: v.array(loanSummary.extend({ borrowerFirstName: v.string() })),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .take(LIST_LIMIT);
    return await Promise.all(
      loans.map(async (loan) => {
        const borrower = await ctx.db.get("users", loan.borrowerId);
        return {
          ...(await summarise(ctx, loan)),
          borrowerFirstName: firstName(borrower),
        };
      }),
    );
  },
});

/** What automation did for a loan, latest first. Leaves out raw error detail. */
export const activity = query({
  args: { loanId: v.id("loans") },
  returns: v.array(v.object({ kind: automationKind, createdAt: v.number() })),
  handler: async (ctx, { loanId }) => {
    await requireParty(ctx, loanId);
    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loanId))
      .order("desc")
      .take(LIST_LIMIT);
    return events
      .filter((event) => event.status === "done" || event.kind === "failed")
      .map(({ kind, createdAt }) => ({ kind, createdAt }))
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});
