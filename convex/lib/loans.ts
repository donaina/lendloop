import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { type DateRange, rangesOverlap, todayUtc } from "./dates";
import { appError } from "./errors";

type LoanStatus = Doc<"loans">["status"];

const transitions: Record<LoanStatus, readonly LoanStatus[]> = {
  requested: ["approved", "declined", "cancelled"],
  approved: ["active", "cancelled"],
  active: ["returned"],
  declined: [],
  returned: [],
  cancelled: [],
};

export function canTransition(from: LoanStatus, to: LoanStatus): boolean {
  return transitions[from].includes(to);
}

export function assertTransition(loan: Doc<"loans">, to: LoanStatus) {
  if (!canTransition(loan.status, to)) throw appError("STATUS_CHANGED");
}

/** The only place a loan's status is written after it is created. */
export async function moveLoan(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  to: LoanStatus,
) {
  assertTransition(loan, to);
  const now = Date.now();
  await ctx.db.patch("loans", loan._id, {
    status: to,
    ...(to === "approved" || to === "declined" ? { decidedAt: now } : {}),
    ...(to === "returned" ? { returnedAt: now } : {}),
  });
}

export async function loansWithStatus(
  ctx: Pick<QueryCtx, "db">,
  toolId: Id<"tools">,
  status: LoanStatus,
) {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", toolId).eq("status", status),
    )
    .collect();
}

/** Approved and active loans: the ones that hold a tool. */
export async function openLoans(
  ctx: Pick<QueryCtx, "db">,
  toolId: Id<"tools">,
) {
  const [approved, active] = await Promise.all([
    loansWithStatus(ctx, toolId, "approved"),
    loansWithStatus(ctx, toolId, "active"),
  ]);
  return [...approved, ...active];
}

export async function assertDatesFree(
  ctx: Pick<QueryCtx, "db">,
  toolId: Id<"tools">,
  range: DateRange,
) {
  const today = todayUtc();
  const taken = (await openLoans(ctx, toolId)).some((loan) => {
    // An overdue tool is still out, so it holds today as well.
    const endDate =
      loan.status === "active" && loan.endDate < today ? today : loan.endDate;
    return rangesOverlap(range, { startDate: loan.startDate, endDate });
  });
  if (taken) throw appError("DATES_TAKEN");
}

/** One pending request per person for the same days, so owners aren't spammed. */
export async function assertNotRequested(
  ctx: Pick<QueryCtx, "db">,
  toolId: Id<"tools">,
  borrowerId: Id<"users">,
  range: DateRange,
) {
  const pending = await loansWithStatus(ctx, toolId, "requested");
  if (
    pending.some(
      (loan) => loan.borrowerId === borrowerId && rangesOverlap(range, loan),
    )
  ) {
    throw appError("ALREADY_REQUESTED");
  }
}
