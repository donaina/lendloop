import { ConvexError } from "convex/values";

/** The server's own message when it sent one, or a safe fallback. */
export function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    if (
      typeof data === "object" &&
      data !== null &&
      "message" in data &&
      typeof data.message === "string"
    ) {
      return data.message;
    }
  }
  return "Something went wrong. Please try again.";
}
