import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { type ActionCtx, env, httpAction } from "./_generated/server";
import { todayUtc } from "./lib/dates";
import { SIGNATURE_HEADER, verifyRequest } from "./lib/signing";

const http = httpRouter();

const answer = (status: number, body: Record<string, string>) =>
  Response.json(body, { status });

/**
 * Wraps an endpoint only n8n may call. There is no user session here: the
 * signature is the whole check, and it runs before the body is parsed.
 */
const fromN8n = (
  handler: (ctx: ActionCtx, body: string) => Promise<Response>,
) =>
  httpAction(async (ctx, request) => {
    const body = await request.text();
    const { pathname, search } = new URL(request.url);
    const trusted = await verifyRequest(
      env.N8N_INBOUND_SECRET,
      request.headers.get(SIGNATURE_HEADER),
      { method: request.method, path: pathname + search, body },
    );
    if (!trusted) return answer(401, { error: "Unauthorized" });
    return await handler(ctx, body);
  });

/** The JSON body's text fields, or null if it isn't an object with a key. */
function readFields(body: string) {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== "object" || parsed === null) return null;
    const fields = new Map(Object.entries(parsed));
    const text = (name: string) => {
      const value: unknown = fields.get(name);
      return typeof value === "string" ? value : "";
    };
    return text("key") === "" ? null : { key: text("key"), text };
  } catch {
    return null;
  }
}

const badRequest = () => answer(400, { error: "Bad request" });

async function markSent(
  ctx: ActionCtx,
  key: string,
  kind: "request_notified" | "reminder_sent",
) {
  const result = await ctx.runMutation(internal.automation.complete, {
    key,
    kind,
  });
  if (result === "invalid") return badRequest();
  return answer(result === "done" ? 200 : 409, { result });
}

http.route({
  path: "/n8n/overdue",
  method: "GET",
  handler: fromN8n(async (ctx) => {
    // n8n builds reminder keys from runDate, so both sides agree on the day.
    const runDate = todayUtc();
    const loans = await ctx.runQuery(internal.automation.overdue, {
      today: runDate,
    });
    return Response.json({ runDate, loans });
  }),
});

http.route({
  path: "/n8n/claim",
  method: "POST",
  handler: fromN8n(async (ctx, body) => {
    const fields = readFields(body);
    if (fields === null) return badRequest();
    const result = await ctx.runMutation(internal.automation.claim, {
      key: fields.key,
    });
    return result === "invalid" ? badRequest() : answer(200, { result });
  }),
});

http.route({
  path: "/n8n/reminder-status",
  method: "POST",
  handler: fromN8n(async (ctx, body) => {
    const fields = readFields(body);
    if (fields === null) return badRequest();
    return await markSent(ctx, fields.key, "reminder_sent");
  }),
});

/** A request notification that was sent, or any workflow run that failed. */
http.route({
  path: "/n8n/event",
  method: "POST",
  handler: fromN8n(async (ctx, body) => {
    const fields = readFields(body);
    if (fields === null) return badRequest();
    const { key, text } = fields;
    if (!key.startsWith("failed:")) {
      return await markSent(ctx, key, "request_notified");
    }
    const result = await ctx.runMutation(internal.automation.recordFailure, {
      key,
      loanId: text("loanId"),
      // Names only. The error message stays in n8n: it can hold an address.
      detail: `${text("workflow")} > ${text("node")}`,
    });
    return result === "invalid" ? badRequest() : answer(200, { result });
  }),
});

export default http;
