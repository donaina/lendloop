import { ConvexError } from "convex/values";

const messages = {
  NOT_SIGNED_IN: "Please sign in to continue.",
  FORBIDDEN: "You don't have access to that.",
  PROFILE_INCOMPLETE: "Your account needs an email address to use LendLoop.",
} as const;

export type ErrorCode = keyof typeof messages;

/**
 * ConvexError data reaches the client in production; ordinary error messages
 * do not. Keep these messages generic: never say whether a record exists.
 */
export function appError(code: ErrorCode) {
  return new ConvexError({ code, message: messages[code] });
}
