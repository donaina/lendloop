import { type Infer, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  mutation,
  type MutationCtx,
  query,
  type QueryCtx,
} from "./_generated/server";
import { requireUser } from "./lib/auth";
import { appError } from "./lib/errors";
import { loansWithStatus, moveLoan, openLoans } from "./lib/loans";
import { toolCategory, toolStatus } from "./lib/validators";

const LIST_LIMIT = 100;

const toolFields = {
  name: v.string(),
  category: toolCategory,
  condition: v.string(),
  description: v.string(),
};
const toolInput = v.object(toolFields);

const ownTool = v.object({
  _id: v.id("tools"),
  ...toolFields,
  status: toolStatus,
});

function cleanInput(input: Infer<typeof toolInput>) {
  const name = input.name.trim();
  const condition = input.condition.trim();
  const description = input.description.trim();
  if (
    !name ||
    name.length > 80 ||
    !condition ||
    condition.length > 80 ||
    description.length > 1000
  ) {
    throw appError("INVALID_INPUT");
  }
  return { name, category: input.category, condition, description };
}

function toolView(tool: Doc<"tools">) {
  const { _id, name, category, condition, description, status } = tool;
  return { _id, name, category, condition, description, status };
}

async function requireListedTool(ctx: MutationCtx, toolId: Id<"tools">) {
  const tool = await ctx.db.get("tools", toolId);
  if (tool === null || tool.status === "removed") throw appError("UNAVAILABLE");
  return tool;
}

/** The only tool data a signed-out visitor can read. */
export const listPublic = query({
  args: {},
  returns: v.array(v.object({ name: v.string(), category: toolCategory })),
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status_category", (q) => q.eq("status", "available"))
      .take(LIST_LIMIT);
    return tools.map(({ name, category }) => ({ name, category }));
  },
});

function listByStatus(
  ctx: QueryCtx,
  status: Doc<"tools">["status"],
  category: Doc<"tools">["category"] | undefined,
) {
  return ctx.db
    .query("tools")
    .withIndex("by_status_category", (q) => {
      const byStatus = q.eq("status", status);
      return category ? byStatus.eq("category", category) : byStatus;
    })
    .take(LIST_LIMIT);
}

export const list = query({
  args: { category: v.optional(toolCategory) },
  returns: v.array(
    ownTool.extend({ isMine: v.boolean(), ownerTrusted: v.boolean() }),
  ),
  handler: async (ctx, { category }) => {
    const user = await requireUser(ctx);
    const tools = [
      ...(await listByStatus(ctx, "available", category)),
      ...(await listByStatus(ctx, "on_loan", category)),
    ];
    return await Promise.all(
      tools.map(async (tool) => {
        const owner = await ctx.db.get("users", tool.ownerId);
        return {
          ...toolView(tool),
          isMine: tool.ownerId === user._id,
          ownerTrusted: owner?.trustedLender ?? false,
        };
      }),
    );
  },
});

export const listMine = query({
  args: {},
  returns: v.array(ownTool),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .collect();
    return tools.filter((tool) => tool.status !== "removed").map(toolView);
  },
});

export const create = mutation({
  args: toolFields,
  returns: v.id("tools"),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await ctx.db.insert("tools", {
      ...cleanInput(args),
      ownerId: user._id,
      status: "available",
      createdAt: Date.now(),
    });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  returns: v.null(),
  handler: async (ctx, { toolId, ...input }) => {
    const user = await requireUser(ctx);
    const tool = await requireListedTool(ctx, toolId);
    if (tool.ownerId !== user._id) throw appError("UNAVAILABLE");
    await ctx.db.patch("tools", toolId, cleanInput(input));
    return null;
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    const user = await requireUser(ctx);
    const tool = await requireListedTool(ctx, toolId);
    if (tool.ownerId !== user._id && user.role !== "admin") {
      throw appError("UNAVAILABLE");
    }
    if ((await openLoans(ctx, toolId)).length > 0) {
      throw appError("TOOL_HAS_LOANS");
    }
    for (const loan of await loansWithStatus(ctx, toolId, "requested")) {
      await moveLoan(ctx, loan, "declined");
    }
    await ctx.db.patch("tools", toolId, { status: "removed" });
    return null;
  },
});
