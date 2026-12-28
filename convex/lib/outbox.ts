import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { appError } from "./errors";
import { firstName } from "./names";

/**
 * Queues the "someone wants your tool" notification. The row and the scheduled
 * send commit with the loan, so there is never one without the other.
 */
export async function queueRequestNotification(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  tool: Doc<"tools">,
  borrower: Doc<"users">,
) {
  const owner = await ctx.db.get("users", loan.ownerId);
  if (owner === null) throw appError("UNAVAILABLE");
  const event = "loan.requested";
  const outboxId = await ctx.db.insert("webhookOutbox", {
    loanId: loan._id,
    event,
    payload: JSON.stringify({
      event,
      loanId: loan._id,
      toolName: tool.name,
      startDate: loan.startDate,
      endDate: loan.endDate,
      ownerFirstName: firstName(owner),
      ownerEmail: owner.email,
      borrowerFirstName: firstName(borrower),
    }),
    attempts: 0,
    nextAttemptAt: Date.now(),
    status: "pending",
  });
  await ctx.scheduler.runAfter(0, internal.outbox.deliver, {
    outboxId,
    attempt: 1,
  });
}
