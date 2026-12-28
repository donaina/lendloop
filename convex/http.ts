import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { type ActionCtx, env, httpAction } from "./_generated/server";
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

/** The `key` from a JSON body, or null if the body is anything else. */
function readKey(body: string): string | null {
  try {
    const key: unknown = JSON.parse(body)?.key;
    return typeof key === "string" ? key : null;
  } catch {
    return null;
  }
}

const badRequest = () => answer(400, { error: "Bad request" });

http.route({
  path: "/n8n/claim",
  method: "POST",
  handler: fromN8n(async (ctx, body) => {
    const key = readKey(body);
    if (key === null) return badRequest();
    const result = await ctx.runMutation(internal.automation.claim, { key });
    return result === "invalid" ? badRequest() : answer(200, { result });
  }),
});

http.route({
  path: "/n8n/event",
  method: "POST",
  handler: fromN8n(async (ctx, body) => {
    const key = readKey(body);
    if (key === null) return badRequest();
    const result = await ctx.runMutation(internal.automation.complete, { key });
    if (result === "invalid") return badRequest();
    return answer(result === "done" ? 200 : 409, { result });
  }),
});

export default http;
