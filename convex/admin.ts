import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { appError } from "./lib/errors";
import { loanStatus } from "./lib/validators";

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
      ownerId: v.id("users"),
      ownerName: v.string(),
      ownerTrusted: v.boolean(),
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
          ownerId: loan.ownerId,
          ownerName: owner?.name ?? "Unknown",
          ownerTrusted: owner?.trustedLender ?? false,
          borrowerName: borrower?.name ?? "Unknown",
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
