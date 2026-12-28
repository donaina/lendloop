import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { requireAdmin, requireUser } from "./lib/auth";
import schema from "./schema";
import { modules } from "./test.setup";

const ada = {
  subject: "clerk_ada",
  name: "Ada Obi",
  email: "ada@example.com",
  emailVerified: true,
};
const ben = {
  subject: "clerk_ben",
  name: "Ben Cole",
  email: "ben@example.com",
  emailVerified: true,
};

const setup = () => convexTest(schema, modules);
const allUsers = (t: ReturnType<typeof setup>) =>
  t.run((ctx) => ctx.db.query("users").take(10));

describe("users.syncCurrent", () => {
  it("rejects a caller who is not signed in", async () => {
    const t = setup();
    await expect(t.mutation(api.users.syncCurrent)).rejects.toThrow(
      "NOT_SIGNED_IN",
    );
    expect(await allUsers(t)).toEqual([]);
  });

  it("creates an ordinary user from the Clerk identity", async () => {
    const t = setup();
    await t.withIdentity(ada).mutation(api.users.syncCurrent);
    expect(await allUsers(t)).toMatchObject([
      {
        clerkId: "clerk_ada",
        name: "Ada Obi",
        email: "ada@example.com",
        role: "user",
        trustedLender: false,
      },
    ]);
  });

  it("updates the caller's row instead of adding another", async () => {
    const t = setup();
    await t.withIdentity(ada).mutation(api.users.syncCurrent);
    await t.withIdentity(ben).mutation(api.users.syncCurrent);
    await t
      .withIdentity({ ...ada, name: "Ada Eze" })
      .mutation(api.users.syncCurrent);
    const users = await allUsers(t);
    expect(users.map((u) => u.name).sort()).toEqual(["Ada Eze", "Ben Cole"]);
  });

  it("refuses a role or id sent by the client", async () => {
    const t = setup();
    await expect(
      t
        .withIdentity(ada)
        .mutation(api.users.syncCurrent, { role: "admin" } as never),
    ).rejects.toThrow();
    expect(await allUsers(t)).toEqual([]);
  });

  it("does not store a user without an email", async () => {
    const t = setup();
    await expect(
      t
        .withIdentity({ ...ada, email: undefined })
        .mutation(api.users.syncCurrent),
    ).rejects.toThrow("PROFILE_INCOMPLETE");
    expect(await allUsers(t)).toEqual([]);
  });

  it("keeps trustedLender and an existing admin role on later syncs", async () => {
    const t = setup();
    await t.withIdentity(ada).mutation(api.users.syncCurrent);
    await t.run(async (ctx) => {
      const user = await ctx.db.query("users").first();
      await ctx.db.patch("users", user!._id, {
        role: "admin",
        trustedLender: true,
      });
    });
    await t.withIdentity(ada).mutation(api.users.syncCurrent);
    expect(await allUsers(t)).toMatchObject([
      { role: "admin", trustedLender: true },
    ]);
  });
});

describe("ADMIN_EMAILS", () => {
  it("makes a listed, verified email an admin, ignoring case and spaces", async () => {
    vi.stubEnv("ADMIN_EMAILS", "someone@example.com, ADA@example.com ");
    const t = setup();
    await t.withIdentity(ada).mutation(api.users.syncCurrent);
    await t.withIdentity(ben).mutation(api.users.syncCurrent);
    const roles = Object.fromEntries(
      (await allUsers(t)).map((u) => [u.clerkId, u.role]),
    );
    expect(roles).toEqual({ clerk_ada: "admin", clerk_ben: "user" });
  });

  it.each([false, undefined])(
    "never makes an email admin when emailVerified is %s",
    async (emailVerified) => {
      vi.stubEnv("ADMIN_EMAILS", "ada@example.com");
      const t = setup();
      await t
        .withIdentity({ ...ada, emailVerified })
        .mutation(api.users.syncCurrent);
      expect(await allUsers(t)).toMatchObject([{ role: "user" }]);
    },
  );
});

describe("users.current", () => {
  it("returns null when signed out or not synced yet", async () => {
    const t = setup();
    expect(await t.query(api.users.current)).toBeNull();
    expect(await t.withIdentity(ada).query(api.users.current)).toBeNull();
  });

  it("returns only the caller's name and role", async () => {
    const t = setup();
    await t.withIdentity(ada).mutation(api.users.syncCurrent);
    await t.withIdentity(ben).mutation(api.users.syncCurrent);
    expect(await t.withIdentity(ben).query(api.users.current)).toEqual({
      name: "Ben Cole",
      role: "user",
    });
  });
});

describe("access helpers", () => {
  it("requireUser rejects signed-out and unsynced callers alike", async () => {
    const t = setup();
    await expect(t.run((ctx) => requireUser(ctx))).rejects.toThrow(
      "NOT_SIGNED_IN",
    );
    await expect(
      t.withIdentity(ada).run((ctx) => requireUser(ctx)),
    ).rejects.toThrow("NOT_SIGNED_IN");
  });

  it("requireUser returns the caller's own row", async () => {
    const t = setup();
    await t.withIdentity(ada).mutation(api.users.syncCurrent);
    await t.withIdentity(ben).mutation(api.users.syncCurrent);
    const user = await t.withIdentity(ben).run((ctx) => requireUser(ctx));
    expect(user.clerkId).toBe("clerk_ben");
  });

  it("requireAdmin rejects ordinary users and accepts admins", async () => {
    const t = setup();
    await t.withIdentity(ada).mutation(api.users.syncCurrent);
    await expect(
      t.withIdentity(ada).run((ctx) => requireAdmin(ctx)),
    ).rejects.toThrow("FORBIDDEN");

    await t.mutation(internal.users.setRole, {
      clerkId: "clerk_ada",
      role: "admin",
    });
    const admin = await t.withIdentity(ada).run((ctx) => requireAdmin(ctx));
    expect(admin.clerkId).toBe("clerk_ada");
  });
});
