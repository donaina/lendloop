import { expect, it } from "vitest";
import { formatAgo, isOverdue } from "./labels";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

it.each([
  [-MINUTE, "just now"], // the server clock can run slightly ahead
  [59_000, "just now"],
  [5 * MINUTE, "5 minutes ago"],
  [HOUR, "1 hour ago"],
  [25 * HOUR, "yesterday"],
  [48 * HOUR, "2 days ago"],
])("%i ms ago reads as %s", (elapsed, text) => {
  expect(formatAgo(1e12, 1e12 + elapsed)).toBe(text);
});

it.each([
  ["active", "2027-03-07T23:59:59Z", false],
  ["active", "2027-03-08T00:00:00Z", true],
  ["returned", "2027-03-08T00:00:00Z", false],
] as const)("a loan that is %s at %s: overdue = %s", (status, now, expected) => {
  const loan = { status, endDate: "2027-03-07" };
  expect(isOverdue(loan, Date.parse(now))).toBe(expected);
});
