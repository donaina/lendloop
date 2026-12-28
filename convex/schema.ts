import { defineSchema, defineTable } from "convex/server";
import {
  automationKind,
  automationStatus,
  loanStatus,
  outboxStatus,
  toolCategory,
  toolStatus,
  userRole,
} from "./lib/validators";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    email: v.string(),
    name: v.string(),
    role: userRole,
    trustedLender: v.boolean(),
  }).index("by_clerkId", ["clerkId"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: toolCategory,
    condition: v.string(),
    description: v.string(),
    status: toolStatus,
    createdAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category_status", ["category", "status"])
    .index("by_status_category", ["status", "category"]),

  loans: defineTable({
    toolId: v.id("tools"),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    // UTC calendar days, YYYY-MM-DD. endDate is inclusive.
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatus,
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool", ["toolId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_status_endDate", ["status", "endDate"]),

  automationEvents: defineTable({
    // Optional because a workflow can fail before it reaches a loan.
    loanId: v.optional(v.id("loans")),
    kind: automationKind,
    status: automationStatus,
    claimedAt: v.optional(v.number()),
    idempotencyKey: v.string(),
    detail: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_idempotencyKey", ["idempotencyKey"])
    .index("by_loan", ["loanId"]),

  webhookOutbox: defineTable({
    loanId: v.id("loans"),
    event: v.string(),
    // The exact JSON string that gets signed and sent.
    payload: v.string(),
    attempts: v.number(),
    nextAttemptAt: v.number(),
    status: outboxStatus,
    lastError: v.optional(v.string()),
  }).index("by_status_nextAttemptAt", ["status", "nextAttemptAt"]),
});
