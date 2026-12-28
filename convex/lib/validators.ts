import { v } from "convex/values";

export const userRole = v.union(v.literal("user"), v.literal("admin"));

export const toolCategory = v.union(
  v.literal("hand_tools"),
  v.literal("power_tools"),
  v.literal("garden"),
  v.literal("ladders"),
  v.literal("cleaning"),
  v.literal("automotive"),
  v.literal("other"),
);

export const toolStatus = v.union(
  v.literal("available"),
  v.literal("on_loan"),
  v.literal("removed"),
);

export const loanStatus = v.union(
  v.literal("requested"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("active"),
  v.literal("returned"),
  v.literal("cancelled"),
);

export const automationKind = v.union(
  v.literal("request_notified"),
  v.literal("reminder_sent"),
  v.literal("failed"),
);

export const automationStatus = v.union(v.literal("claimed"), v.literal("done"));

export const outboxStatus = v.union(
  v.literal("pending"),
  v.literal("sent"),
  v.literal("dead"),
);
