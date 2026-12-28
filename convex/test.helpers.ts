import { convexTest } from "convex-test";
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
