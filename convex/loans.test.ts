import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { canTransition } from "./lib/loans";
import {
  addTool,
  freezeTime,
  getLoan,
  getTool,
  type Person,
  setup,
  signIn,
} from "./test.helpers";

const setDay = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00Z`));

beforeEach(() => {
  freezeTime("2027-03-01");
});
afterEach(() => {
  vi.useRealTimers();
});

const dates = { startDate: "2027-03-05", endDate: "2027-03-07" };

async function scene() {
  const t = setup();
  const ada = await signIn(t, "Ada Obi"); // owner
  const ben = await signIn(t, "Ben Cole"); // borrower
  const cat = await signIn(t, "Cat Diaz"); // bystander
  const toolId = await addTool(ada);
  const request = (
    who: Person = ben,
    range: { startDate: string; endDate: string } = dates,
  ) => who.mutation(api.loans.request, { toolId, ...range });
  return { t, ada, ben, cat, toolId, request };
}

type Step = "approve" | "decline" | "markPickedUp" | "markReturned" | "cancel";
const act = (who: Person, step: Step, loanId: Id<"loans">) =>
  who.mutation(api.loans[step], { loanId });

describe("allowed transitions", () => {
  const statuses = [
    "requested",
    "approved",
    "declined",
    "active",
    "returned",
    "cancelled",
  ] as const;
  const allowed = [
    "requested>approved",
    "requested>declined",
    "requested>cancelled",
    "approved>active",
    "approved>cancelled",
    "active>returned",
  ];

  it("permits exactly the ones in the spec", () => {
    const found = statuses.flatMap((from) =>
      statuses
        .filter((to) => canTransition(from, to))
        .map((to) => `${from}>${to}`),
    );
    expect(found.sort()).toEqual([...allowed].sort());
  });
});

describe("loans.request", () => {
  it("rejects signed-out callers", async () => {
    const { t, toolId } = await scene();
    await expect(
      t.mutation(api.loans.request, { toolId, ...dates }),
    ).rejects.toThrow("NOT_SIGNED_IN");
  });

  it("records both people from the server side", async () => {
    const { t, ben, toolId, request } = await scene();
    await expect(
      ben.mutation(api.loans.request, {
        toolId,
        ...dates,
        borrowerId: "x",
      } as never),
    ).rejects.toThrow();
    const loan = await getLoan(t, await request());
    const [owner, borrower] = await t.run(async (ctx) => [
      await ctx.db.get("users", loan!.ownerId),
      await ctx.db.get("users", loan!.borrowerId),
    ]);
    expect(owner?.name).toBe("Ada Obi");
    expect(borrower?.name).toBe("Ben Cole");
    expect(loan).toMatchObject({ status: "requested", ...dates });
  });

  it("rejects borrowing your own tool", async () => {
    const { ada, request } = await scene();
    await expect(request(ada)).rejects.toThrow("OWN_TOOL");
  });

  it("rejects a second pending request for the same days, by the same person", async () => {
    const { ada, cat, ben, request } = await scene();
    const first = await request();
    const overlapping = { startDate: "2027-03-07", endDate: "2027-03-09" };
    await expect(request(ben, overlapping)).rejects.toThrow(
      "ALREADY_REQUESTED",
    );
    await expect(request(cat, overlapping)).resolves.toBeTruthy();
    await expect(
      request(ben, { startDate: "2027-03-08", endDate: "2027-03-09" }),
    ).resolves.toBeTruthy();
    await act(ada, "decline", first);
    await expect(request()).resolves.toBeTruthy();
  });

  it("rejects a removed tool", async () => {
    const { ada, toolId, request } = await scene();
    await ada.mutation(api.tools.remove, { toolId });
    await expect(request()).rejects.toThrow("UNAVAILABLE");
  });

  it.each([
    ["in the past", "2027-02-28", "2027-03-02"],
    ["ending before it starts", "2027-03-07", "2027-03-05"],
    ["not a real day", "2027-02-30", "2027-03-05"],
    ["not ISO format", "5/3/2027", "2027-03-07"],
  ])("rejects a range %s", async (_name, startDate, endDate) => {
    const { ben, request } = await scene();
    await expect(request(ben, { startDate, endDate })).rejects.toThrow(
      "INVALID_DATES",
    );
  });

  it("accepts a one-day loan starting today", async () => {
    const { ben, request } = await scene();
    const today = { startDate: "2027-03-01", endDate: "2027-03-01" };
    await expect(request(ben, today)).resolves.toBeTruthy();
  });

  it("rejects dates sharing a day with an approved loan, allows the day after", async () => {
    const { ada, cat, request } = await scene();
    await act(ada, "approve", await request());
    await expect(
      request(cat, { startDate: "2027-03-07", endDate: "2027-03-09" }),
    ).rejects.toThrow("DATES_TAKEN");
    await expect(
      request(cat, { startDate: "2027-03-08", endDate: "2027-03-09" }),
    ).resolves.toBeTruthy();
  });

  it("allows later dates while the tool is out, but not today if it is overdue", async () => {
    const { ada, cat, request } = await scene();
    const loanId = await request();
    await act(ada, "approve", loanId);
    setDay("2027-03-05");
    await act(ada, "markPickedUp", loanId);
    setDay("2027-03-10"); // three days overdue
    await expect(
      request(cat, { startDate: "2027-03-10", endDate: "2027-03-11" }),
    ).rejects.toThrow("DATES_TAKEN");
    await expect(
      request(cat, { startDate: "2027-03-20", endDate: "2027-03-21" }),
    ).resolves.toBeTruthy();
  });
});

describe("only the right person can act", () => {
  it.each(["approve", "decline"] as const)(
    "%s: owner only, so a borrower can't approve their own request",
    async (step) => {
      const { t, ben, cat, request } = await scene();
      const loanId = await request();
      for (const person of [ben, cat]) {
        await expect(act(person, step, loanId)).rejects.toThrow("UNAVAILABLE");
      }
      expect(await getLoan(t, loanId)).toMatchObject({ status: "requested" });
    },
  );

  it("markPickedUp and markReturned: owner only", async () => {
    const { ada, ben, cat, request } = await scene();
    const loanId = await request();
    await act(ada, "approve", loanId);
    setDay("2027-03-05");
    for (const person of [ben, cat]) {
      await expect(act(person, "markPickedUp", loanId)).rejects.toThrow(
        "UNAVAILABLE",
      );
    }
    await act(ada, "markPickedUp", loanId);
    for (const person of [ben, cat]) {
      await expect(act(person, "markReturned", loanId)).rejects.toThrow(
        "UNAVAILABLE",
      );
    }
  });

  it("cancel: borrower any time before pickup, owner only once approved", async () => {
    const { t, ada, ben, cat, request } = await scene();
    const first = await request();
    await expect(act(cat, "cancel", first)).rejects.toThrow("UNAVAILABLE");
    await expect(act(ada, "cancel", first)).rejects.toThrow("STATUS_CHANGED");
    await act(ben, "cancel", first);
    expect(await getLoan(t, first)).toMatchObject({ status: "cancelled" });

    for (const person of [ada, ben]) {
      const loanId = await request();
      await act(ada, "approve", loanId);
      await act(person, "cancel", loanId);
      expect(await getLoan(t, loanId)).toMatchObject({ status: "cancelled" });
    }
  });

  it("rejects signed-out callers everywhere", async () => {
    const { t, request } = await scene();
    const loanId = await request();
    for (const step of [
      "approve",
      "decline",
      "markPickedUp",
      "markReturned",
      "cancel",
    ] as const) {
      await expect(t.mutation(api.loans[step], { loanId })).rejects.toThrow(
        "NOT_SIGNED_IN",
      );
    }
    for (const list of ["listMine", "listIncoming"] as const) {
      await expect(t.query(api.loans[list])).rejects.toThrow("NOT_SIGNED_IN");
    }
  });
});

describe("lifecycle", () => {
  it("runs from request to return and keeps the tool's status in step", async () => {
    const { t, ada, toolId, request } = await scene();
    const loanId = await request();
    await act(ada, "approve", loanId);
    expect(await getTool(t, toolId)).toMatchObject({ status: "available" });

    await expect(act(ada, "markPickedUp", loanId)).rejects.toThrow("TOO_EARLY");
    setDay("2027-03-05");
    await act(ada, "markPickedUp", loanId);
    expect(await getTool(t, toolId)).toMatchObject({ status: "on_loan" });

    await act(ada, "markReturned", loanId);
    expect(await getTool(t, toolId)).toMatchObject({ status: "available" });
    expect(await getLoan(t, loanId)).toMatchObject({
      status: "returned",
      decidedAt: expect.any(Number),
      returnedAt: expect.any(Number),
    });
  });

  it("won't approve a second overlapping request", async () => {
    const { t, ada, ben, cat, request } = await scene();
    const first = await request(ben);
    const second = await request(cat);
    await act(ada, "approve", first);
    await expect(act(ada, "approve", second)).rejects.toThrow("DATES_TAKEN");
    expect(await getLoan(t, second)).toMatchObject({ status: "requested" });
  });

  it("won't approve or hand over once the dates have passed", async () => {
    const { ada, cat, request } = await scene();
    const approved = await request();
    await act(ada, "approve", approved);
    const later = { startDate: "2027-03-08", endDate: "2027-03-08" };
    const pending = await request(cat, later);
    setDay("2027-03-09");
    await expect(act(ada, "approve", pending)).rejects.toThrow("DATES_PASSED");
    await expect(act(ada, "markPickedUp", approved)).rejects.toThrow(
      "DATES_PASSED",
    );
  });

  it("won't hand over a tool that is still out", async () => {
    const { ada, cat, request } = await scene();
    const first = await request();
    const second = await request(cat, {
      startDate: "2027-03-08",
      endDate: "2027-03-09",
    });
    await act(ada, "approve", first);
    await act(ada, "approve", second);
    setDay("2027-03-05");
    await act(ada, "markPickedUp", first);
    setDay("2027-03-08");
    await expect(act(ada, "markPickedUp", second)).rejects.toThrow(
      "TOOL_STILL_OUT",
    );
  });

  it("rejects steps that don't fit the current status", async () => {
    const { ada, ben, request } = await scene();
    const loanId = await request();
    await expect(act(ada, "markPickedUp", loanId)).rejects.toThrow(
      "STATUS_CHANGED",
    );
    await expect(act(ada, "markReturned", loanId)).rejects.toThrow(
      "STATUS_CHANGED",
    );
    await act(ada, "decline", loanId);
    for (const step of ["approve", "decline"] as const) {
      await expect(act(ada, step, loanId)).rejects.toThrow("STATUS_CHANGED");
    }
    await expect(act(ben, "cancel", loanId)).rejects.toThrow("STATUS_CHANGED");
  });
});

describe("reading loans", () => {
  it("shows each person only their own side, without emails or surnames", async () => {
    const { ada, ben, cat, request } = await scene();
    const loanId = await request();
    const base = {
      _id: loanId,
      toolName: "Cordless drill",
      ...dates,
      status: "requested",
    };
    expect(await ben.query(api.loans.listMine)).toEqual([base]);
    expect(await ada.query(api.loans.listIncoming)).toEqual([
      { ...base, borrowerFirstName: "Ben" },
    ]);
    expect(await ada.query(api.loans.listMine)).toEqual([]);
    expect(await ben.query(api.loans.listIncoming)).toEqual([]);
    for (const list of ["listMine", "listIncoming"] as const) {
      expect(await cat.query(api.loans[list])).toEqual([]);
    }
  });

  it("activity: only the two people involved, kind and time only", async () => {
    const { t, ada, ben, cat, request } = await scene();
    const loanId = await request();
    await t.run(async (ctx) => {
      const event = { loanId, createdAt: 1, detail: "secret stack trace" };
      await ctx.db.insert("automationEvents", {
        ...event,
        kind: "request_notified",
        status: "done",
        idempotencyKey: "a",
      });
      await ctx.db.insert("automationEvents", {
        ...event,
        kind: "reminder_sent",
        status: "claimed",
        idempotencyKey: "b",
      });
    });
    for (const person of [ada, ben]) {
      expect(await person.query(api.loans.activity, { loanId })).toEqual([
        { kind: "request_notified", createdAt: 1 },
      ]);
    }
    await expect(cat.query(api.loans.activity, { loanId })).rejects.toThrow(
      "UNAVAILABLE",
    );
  });
});
