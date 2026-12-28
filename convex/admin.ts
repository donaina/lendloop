import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { appError } from "./lib/errors";
import { loanStatus, toolCategory, toolStatus } from "./lib/validators";

const LIST_LIMIT = 100;

export const listAllLoans = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("loans"),
      toolName: v.string(),
      startDate: v.string(),
      endDate: v.string(),
      status: loanStatus,
      ownerName: v.string(),
      borrowerName: v.string(),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(LIST_LIMIT);
    return await Promise.all(
      loans.map(async (loan) => {
        const [tool, owner, borrower] = await Promise.all([
          ctx.db.get("tools", loan.toolId),
          ctx.db.get("users", loan.ownerId),
          ctx.db.get("users", loan.borrowerId),
        ]);
        return {
          _id: loan._id,
          toolName: tool?.name ?? "Unknown tool",
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          ownerName: owner?.name ?? "Unknown",
          borrowerName: borrower?.name ?? "Unknown",
        };
      }),
    );
  },
});

/** Every tool on the board, for removing listings and marking lenders. */
export const listTools = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("tools"),
      name: v.string(),
      category: toolCategory,
      status: toolStatus,
      ownerId: v.id("users"),
      ownerName: v.string(),
      ownerTrusted: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const [available, onLoan] = await Promise.all(
      (["available", "on_loan"] as const).map((status) =>
        ctx.db
          .query("tools")
          .withIndex("by_status_category", (q) => q.eq("status", status))
          .take(LIST_LIMIT),
      ),
    );
    return await Promise.all(
      [...available, ...onLoan].map(async (tool) => {
        const owner = await ctx.db.get("users", tool.ownerId);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          status: tool.status,
          ownerId: tool.ownerId,
          ownerName: owner?.name ?? "Unknown",
          ownerTrusted: owner?.trustedLender ?? false,
        };
      }),
    );
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    if ((await ctx.db.get("users", userId)) === null) {
      throw appError("UNAVAILABLE");
    }
    await ctx.db.patch("users", userId, { trustedLender: trusted });
    return null;
  },
});
