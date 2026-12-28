import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { SIGNATURE_HEADER, signRequest } from "./lib/signing";

const MINUTE = 60_000;
/** Waits between attempts. One more attempt than there are waits. */
const RETRY_WAITS = [1, 5, 25, 125].map((minutes) => minutes * MINUTE);
const MAX_ATTEMPTS = RETRY_WAITS.length + 1;
const SEND_TIMEOUT = 30_000;
/** How long the last attempt gets to report back before it counts as lost. */
const LAST_ATTEMPT_GRACE = 2 * MINUTE;

const attemptArgs = { outboxId: v.id("webhookOutbox"), attempt: v.number() };

/**
 * Records an attempt and schedules the next one before anything is sent.
 * Convex never reruns an action that dies, so the retry has to exist first;
 * it does nothing if this attempt succeeds.
 *
 * Returns the payload to send, or null when there is nothing to do.
 */
export const beginAttempt = internalMutation({
  args: attemptArgs,
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { outboxId, attempt }) => {
    const row = await ctx.db.get("webhookOutbox", outboxId);
    if (row?.status !== "pending" || row.attempts !== attempt - 1) return null;
    if (attempt > MAX_ATTEMPTS) {
      await ctx.db.patch("webhookOutbox", outboxId, {
        status: "dead",
        lastError: row.lastError ?? "The sender stopped before reporting back",
      });
      console.error(`Outbox row ${outboxId} is dead`);
      return null;
    }
    const wait = RETRY_WAITS[attempt - 1] ?? LAST_ATTEMPT_GRACE;
    await ctx.db.patch("webhookOutbox", outboxId, {
      attempts: attempt,
      nextAttemptAt: Date.now() + wait,
    });
    await ctx.scheduler.runAfter(wait, internal.outbox.deliver, {
      outboxId,
      attempt: attempt + 1,
    });
    return row.payload;
  },
});

export const deliver = internalAction({
  args: attemptArgs,
  returns: v.null(),
  handler: async (ctx, args) => {
    const payload = await ctx.runMutation(internal.outbox.beginAttempt, args);
    if (payload === null) return null;
    const error = await send(payload);
    await ctx.runMutation(internal.outbox.finishAttempt, { ...args, error });
    return null;
  },
});

/** Returns a short error with no response body, or null on success. */
async function send(payload: string): Promise<string | null> {
  const url = new URL(env.N8N_REQUEST_WEBHOOK_URL);
  const signature = await signRequest(env.N8N_OUTBOUND_SECRET, {
    method: "POST",
    path: url.pathname + url.search,
    body: payload,
  });
  try {
    const response = await fetch(url.href, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [SIGNATURE_HEADER]: signature,
      },
      body: payload,
      signal: AbortSignal.timeout(SEND_TIMEOUT),
    });
    return response.ok ? null : `n8n answered ${response.status}`;
  } catch (error) {
    return error instanceof Error && error.name === "TimeoutError"
      ? "n8n took too long to answer"
      : "Could not reach n8n";
  }
}

export const finishAttempt = internalMutation({
  args: { ...attemptArgs, error: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { outboxId, attempt, error }) => {
    const row = await ctx.db.get("webhookOutbox", outboxId);
    if (row === null || row.status === "sent") return null;
    if (error === null) {
      await ctx.db.patch("webhookOutbox", outboxId, {
        status: "sent",
        lastError: undefined,
      });
      return null;
    }
    // A later attempt has taken over, so this result is out of date.
    if (row.status !== "pending" || row.attempts !== attempt) return null;
    const dead = attempt === MAX_ATTEMPTS;
    await ctx.db.patch("webhookOutbox", outboxId, {
      lastError: error,
      ...(dead ? { status: "dead" as const } : {}),
    });
    if (dead) console.error(`Outbox row ${outboxId} is dead: ${error}`);
    return null;
  },
});

/** For operators: npx convex run outbox:listDead */
export const listDead = internalQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("webhookOutbox"),
      loanId: v.id("loans"),
      event: v.string(),
      lastError: v.optional(v.string()),
    }),
  ),
  handler: async (ctx) => {
    const dead = await ctx.db
      .query("webhookOutbox")
      .withIndex("by_status_nextAttemptAt", (q) => q.eq("status", "dead"))
      .order("desc")
      .take(100);
    return dead.map(({ _id, loanId, event, lastError }) => ({
      _id,
      loanId,
      event,
      lastError,
    }));
  },
});

/** For operators: npx convex run outbox:requeue '{"outboxId":"..."}' */
export const requeue = internalMutation({
  args: { outboxId: v.id("webhookOutbox") },
  returns: v.null(),
  handler: async (ctx, { outboxId }) => {
    const row = await ctx.db.get("webhookOutbox", outboxId);
    if (row?.status !== "dead") {
      throw new Error("Only dead rows can be requeued");
    }
    await ctx.db.patch("webhookOutbox", outboxId, {
      status: "pending",
      attempts: 0,
      nextAttemptAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.outbox.deliver, {
      outboxId,
      attempt: 1,
    });
    return null;
  },
});
