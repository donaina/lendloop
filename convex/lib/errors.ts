import { ConvexError } from "convex/values";

const messages = {
  NOT_SIGNED_IN: "Please sign in to continue.",
  FORBIDDEN: "You don't have access to that.",
  PROFILE_INCOMPLETE: "Your account needs an email address to use LendLoop.",
  // One answer for "doesn't exist", "was removed" and "isn't yours".
  UNAVAILABLE: "That isn't available. It may have been removed.",
  INVALID_INPUT: "Check the details: a required field is empty or too long.",
  INVALID_DATES: "Choose a first day from today on, and a last day that isn't before it.",
  DATES_TAKEN: "Those dates overlap a loan that's already approved.",
  ALREADY_REQUESTED:
    "You've already asked for this tool on some of those dates.",
  DATES_PASSED: "The dates for this loan have already passed.",
  OWN_TOOL: "This is your own tool, so you can't borrow it.",
  STATUS_CHANGED: "This loan has moved on, so that step no longer applies.",
  TOO_EARLY: "This loan hasn't started yet.",
  TOOL_STILL_OUT: "This tool is still out on another loan.",
  TOOL_HAS_LOANS:
    "This tool has an approved or active loan. Finish or cancel it first.",
} as const;

export type ErrorCode = keyof typeof messages;

/**
 * ConvexError data reaches the client in production; ordinary error messages
 * do not. Keep these messages generic: never say whether a record exists.
 */
export function appError(code: ErrorCode) {
  return new ConvexError({ code, message: messages[code] });
}
