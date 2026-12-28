import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import {
  addTool,
  drill,
  freezeTime,
  getLoan,
  getTool,
  setup,
  signIn,
} from "./test.helpers";

beforeEach(() => freezeTime("2027-03-01"));
afterEach(() => {
  vi.useRealTimers();
});

const future = { startDate: "2099-01-10", endDate: "2099-01-12" };

async function scene() {
  const t = setup();
  const ada = await signIn(t, "Ada Obi");
  const ben = await signIn(t, "Ben Cole");
  const toolId = await addTool(ada);
  return { t, ada, ben, toolId };
}

describe("tools.listPublic", () => {
  it("shows signed-out visitors only the name and category of available tools", async () => {
    const { t, ada, toolId } = await scene();
    const onLoan = await addTool(ada, { name: "Ladder" });
    const removed = await addTool(ada, { name: "Rake" });
    await t.run(async (ctx) => {
      await ctx.db.patch("tools", onLoan, { status: "on_loan" });
      await ctx.db.patch("tools", removed, { status: "removed" });
    });
    expect(await t.query(api.tools.listPublic)).toEqual([
      { name: "Cordless drill", category: "power_tools" },
    ]);
    expect(toolId).toBeTruthy();
  });
});

describe("tools.list", () => {
  it("rejects signed-out callers", async () => {
    const { t } = await scene();
    await expect(t.query(api.tools.list, {})).rejects.toThrow("NOT_SIGNED_IN");
  });

  it("returns the trusted flag but no owner personal data", async () => {
    const { t, ben, toolId } = await scene();
    await t.run(async (ctx) => {
      const tool = await ctx.db.get("tools", toolId);
      await ctx.db.patch("users", tool!.ownerId, { trustedLender: true });
    });
    expect(await ben.query(api.tools.list, {})).toEqual([
      {
        _id: toolId,
        ...drill,
        status: "available",
        isMine: false,
        ownerTrusted: true,
      },
    ]);
  });

  it("filters by category, includes tools on loan and hides removed ones", async () => {
    const { t, ada, ben } = await scene();
    const rake = await addTool(ada, { name: "Rake", category: "garden" });
    const hoe = await addTool(ada, { name: "Hoe", category: "garden" });
    await t.run(async (ctx) => {
      await ctx.db.patch("tools", rake, { status: "on_loan" });
      await ctx.db.patch("tools", hoe, { status: "removed" });
    });
    const garden = await ben.query(api.tools.list, { category: "garden" });
    expect(garden.map((x) => [x.name, x.status])).toEqual([["Rake", "on_loan"]]);
  });
});

describe("tools.create", () => {
  it("rejects signed-out callers and a client-supplied owner", async () => {
    const { t, ben } = await scene();
    await expect(t.mutation(api.tools.create, drill)).rejects.toThrow(
      "NOT_SIGNED_IN",
    );
    await expect(
      ben.mutation(api.tools.create, { ...drill, ownerId: "x" } as never),
    ).rejects.toThrow();
  });

  it("takes the owner from the identity", async () => {
    const { ada, ben } = await scene();
    await addTool(ben, { name: "Saw" });
    const names = async (p: typeof ada) =>
      (await p.query(api.tools.listMine)).map((x) => x.name);
    expect(await names(ada)).toEqual(["Cordless drill"]);
    expect(await names(ben)).toEqual(["Saw"]);
  });

  it.each([{ name: "   " }, { name: "x".repeat(81) }, { condition: "" }])(
    "rejects invalid text %o",
    async (fields) => {
      const { ada } = await scene();
      await expect(addTool(ada, fields)).rejects.toThrow("INVALID_INPUT");
    },
  );
});

describe("tools.update", () => {
  it("lets the owner edit, trimming text", async () => {
    const { t, ada, toolId } = await scene();
    await ada.mutation(api.tools.update, { toolId, ...drill, name: " Drill " });
    expect(await getTool(t, toolId)).toMatchObject({ name: "Drill" });
  });

  it("gives the same error for someone else's tool and a removed one", async () => {
    const { t, ada, ben, toolId } = await scene();
    const edit = { toolId, ...drill, name: "Hacked" };
    await expect(ben.mutation(api.tools.update, edit)).rejects.toThrow(
      "UNAVAILABLE",
    );
    await t.run((ctx) => ctx.db.patch("tools", toolId, { status: "removed" }));
    await expect(ada.mutation(api.tools.update, edit)).rejects.toThrow(
      "UNAVAILABLE",
    );
    expect(await getTool(t, toolId)).toMatchObject({ name: "Cordless drill" });
  });

  it("does not let an admin edit someone else's tool", async () => {
    const { t, ben, toolId } = await scene();
    await makeAdmin(t, "clerk_ben");
    await expect(
      ben.mutation(api.tools.update, { toolId, ...drill }),
    ).rejects.toThrow("UNAVAILABLE");
  });
});

describe("tools.remove", () => {
  it("rejects a neighbour, allows the owner", async () => {
    const { t, ada, ben, toolId } = await scene();
    await expect(ben.mutation(api.tools.remove, { toolId })).rejects.toThrow(
      "UNAVAILABLE",
    );
    await ada.mutation(api.tools.remove, { toolId });
    expect(await getTool(t, toolId)).toMatchObject({ status: "removed" });
    expect(await ada.query(api.tools.listMine)).toEqual([]);
  });

  it("allows an admin", async () => {
    const { t, ben, toolId } = await scene();
    await makeAdmin(t, "clerk_ben");
    await ben.mutation(api.tools.remove, { toolId });
    expect(await getTool(t, toolId)).toMatchObject({ status: "removed" });
  });

  it("declines pending requests", async () => {
    const { t, ada, ben, toolId } = await scene();
    const loanId = await ben.mutation(api.loans.request, { toolId, ...future });
    await ada.mutation(api.tools.remove, { toolId });
    expect(await getLoan(t, loanId)).toMatchObject({
      status: "declined",
      decidedAt: expect.any(Number),
    });
  });

  it.each(["approved", "active"] as const)(
    "is blocked while a loan is %s, even for an admin",
    async (status) => {
      const { t, ada, ben, toolId } = await scene();
      const loanId = await ben.mutation(api.loans.request, {
        toolId,
        ...future,
      });
      await t.run((ctx) => ctx.db.patch("loans", loanId, { status }));
      await makeAdmin(t, "clerk_ben");
      for (const person of [ada, ben]) {
        await expect(
          person.mutation(api.tools.remove, { toolId }),
        ).rejects.toThrow("TOOL_HAS_LOANS");
      }
      expect(await getTool(t, toolId)).toMatchObject({ status: "available" });
    },
  );
});

async function makeAdmin(t: ReturnType<typeof setup>, clerkId: string) {
  await t.mutation(internal.users.setRole, { clerkId, role: "admin" });
}
