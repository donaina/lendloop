import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import {
  addTool,
  freezeTime,
  setup,
  signIn,
} from "./test.helpers";

beforeEach(() => freezeTime("2027-03-01"));
afterEach(() => {
  vi.useRealTimers();
});

async function scene() {
  const t = setup();
  const ada = await signIn(t, "Ada Obi");
  const ben = await signIn(t, "Ben Cole");
  const root = await signIn(t, "Root Admin");
  await t.mutation(internal.users.setRole, {
    clerkId: "clerk_root",
    role: "admin",
  });
  const toolId = await addTool(ada);
  const loanId = await ben.mutation(api.loans.request, {
    toolId,
    startDate: "2099-01-10",
    endDate: "2099-01-12",
  });
  const ownerId = (await t.run((ctx) => ctx.db.get("tools", toolId)))!.ownerId;
  return { t, ada, ben, root, loanId, ownerId };
}

describe("admin functions", () => {
  it("reject signed-out and ordinary users", async () => {
    const { t, ada, ownerId } = await scene();
    await expect(t.query(api.admin.listAllLoans)).rejects.toThrow(
      "NOT_SIGNED_IN",
    );
    await expect(ada.query(api.admin.listAllLoans)).rejects.toThrow(
      "FORBIDDEN",
    );
    const change = { userId: ownerId, trusted: true };
    await expect(
      t.mutation(api.admin.setTrustedLender, change),
    ).rejects.toThrow("NOT_SIGNED_IN");
    await expect(
      ada.mutation(api.admin.setTrustedLender, change),
    ).rejects.toThrow("FORBIDDEN");
    const owner = await t.run((ctx) => ctx.db.get("users", ownerId));
    expect(owner?.trustedLender).toBe(false);
  });

  it("list every loan without emails", async () => {
    const { root, loanId, ownerId } = await scene();
    expect(await root.query(api.admin.listAllLoans)).toEqual([
      {
        _id: loanId,
        toolName: "Cordless drill",
        startDate: "2099-01-10",
        endDate: "2099-01-12",
        status: "requested",
        ownerId,
        ownerName: "Ada Obi",
        ownerTrusted: false,
        borrowerName: "Ben Cole",
      },
    ]);
  });

  it("set and clear Trusted Lender", async () => {
    const { ben, root, ownerId } = await scene();
    for (const trusted of [true, false]) {
      await root.mutation(api.admin.setTrustedLender, {
        userId: ownerId,
        trusted,
      });
      const [tool] = await ben.query(api.tools.list, {});
      expect(tool.ownerTrusted).toBe(trusted);
    }
  });
});
