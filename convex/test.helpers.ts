import { convexTest } from "convex-test";
import { vi } from "vitest";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

export const setup = () => convexTest(schema, modules);
export type TestBackend = ReturnType<typeof setup>;

/** Signs a person in and syncs them, as the app does on first visit. */
export async function signIn(t: TestBackend, name: string) {
  const first = name.split(" ")[0].toLowerCase();
  const as = t.withIdentity({
    subject: `clerk_${first}`,
    name,
    email: `${first}@example.com`,
    emailVerified: true,
  });
  await as.mutation(api.users.syncCurrent);
  return as;
}
export type Person = Awaited<ReturnType<typeof signIn>>;

export const drill = {
  name: "Cordless drill",
  category: "power_tools" as Doc<"tools">["category"],
  condition: "Good",
  description: "18V with two batteries",
};

export const addTool = (owner: Person, fields: Partial<typeof drill> = {}) =>
  owner.mutation(api.tools.create, { ...drill, ...fields });

export const getTool = (t: TestBackend, id: Id<"tools">) =>
  t.run((ctx) => ctx.db.get("tools", id));
export const getLoan = (t: TestBackend, id: Id<"loans">) =>
  t.run((ctx) => ctx.db.get("loans", id));

/**
 * Fixes the date and holds scheduled functions, so a loan request doesn't try
 * to reach n8n. Pair with vi.useRealTimers().
 */
export function freezeTime(day: string) {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(`${day}T12:00:00Z`));
}

export const testSecrets = { outbound: "outbound-test", inbound: "inbound-test" };
export const testWebhookUrl = "http://n8n.test/webhook/lendloop-request";

export function stubIntegrationEnv() {
  vi.stubEnv("N8N_REQUEST_WEBHOOK_URL", testWebhookUrl);
  vi.stubEnv("N8N_OUTBOUND_SECRET", testSecrets.outbound);
  vi.stubEnv("N8N_INBOUND_SECRET", testSecrets.inbound);
}
