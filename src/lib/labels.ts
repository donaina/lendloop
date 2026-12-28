import type { Doc } from "../../convex/_generated/dataModel";

export type ToolCategory = Doc<"tools">["category"];
export type ToolStatus = Doc<"tools">["status"];
export type LoanStatus = Doc<"loans">["status"];

export const categoryLabels: Record<ToolCategory, string> = {
  hand_tools: "Hand tools",
  power_tools: "Power tools",
  garden: "Garden",
  ladders: "Ladders",
  cleaning: "Cleaning",
  automotive: "Automotive",
  other: "Other",
};

export const categories = Object.keys(categoryLabels) as ToolCategory[];

export const toolStatusLabels: Record<ToolStatus, string> = {
  available: "Available",
  on_loan: "On loan",
  removed: "Removed",
};

export const loanStatusLabels: Record<LoanStatus, string> = {
  requested: "Waiting for owner",
  approved: "Approved",
  declined: "Declined",
  active: "On loan",
  returned: "Returned",
  cancelled: "Cancelled",
};

export const activityLabels: Record<
  Doc<"automationEvents">["kind"],
  string
> = {
  request_notified: "Request email sent",
  reminder_sent: "Reminder sent",
  failed: "An automatic email had a problem",
};

const relativeFormat = new Intl.RelativeTimeFormat("en-GB", {
  numeric: "auto",
});

/** "just now", "5 minutes ago", "2 days ago" */
export function formatAgo(time: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - time) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return relativeFormat.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relativeFormat.format(-hours, "hour");
  return relativeFormat.format(-Math.floor(hours / 24), "day");
}

/** Out past its last day. Days are UTC, as they are on the server. */
export function isOverdue(
  loan: { status: LoanStatus; endDate: string },
  now: number,
): boolean {
  const today = new Date(now).toISOString().slice(0, 10);
  return loan.status === "active" && loan.endDate < today;
}

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Loan dates are UTC calendar days, so they must be shown in UTC too. */
export function formatRange(startDate: string, endDate: string): string {
  const start = dayFormat.format(new Date(startDate));
  if (startDate === endDate) return start;
  return `${start} to ${dayFormat.format(new Date(endDate))}`;
}
