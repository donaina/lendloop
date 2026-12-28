import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { signRequest } from "./lib/signing";
import {
  addTool,
  freezeTime,
  setup,
  signIn,
  stubIntegrationEnv,
  type TestBackend,
  testSecrets,
} from "./test.helpers";

const MINUTE = 60_000;

beforeEach(() => {
  freezeTime("2027-03-01");
  stubIntegrationEnv();
});
afterEach(() => {
  vi.useRealTimers();
});

async function scene() {
  const t = setup();
  const ada = await signIn(t, "Ada Obi");
  const ben = await signIn(t, "Ben Cole");
  const toolId = await addTool(ada);
  const loanId = await ben.mutation(api.loans.request, {
    toolId,
    startDate: "2027-03-05",
    endDate: "2027-03-07",
  });
  return { t, ada, ben, loanId, key: `request_notified:${loanId}` };
}

async function post(
  t: TestBackend,
  path: string,
  payload: unknown,
  secret = testSecrets.inbound,
) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  const signature = await signRequest(secret, { method: "POST", path, body });
  return await t.fetch(path, {
    method: "POST",
    body,
    headers: { "X-LendLoop-Signature": signature },
  });
}

const claim = async (t: TestBackend, key: string) =>
  (await (await post(t, "/n8n/claim", { key })).json()).result;

/** Ben's loan was due on 7 March and it is now the 10th. */
async function overdueScene() {
  const all = await scene();
  await all.t.run((ctx) =>
    ctx.db.patch("loans", all.loanId, { status: "active" }),
  );
  vi.setSystemTime(new Date("2027-03-10T08:00:00Z"));
  return { ...all, reminder: `reminder:${all.loanId}:2027-03-10` };
}

async function getOverdue(t: TestBackend, secret = testSecrets.inbound) {
  const path = "/n8n/overdue";
  const signature = await signRequest(secret, { method: "GET", path, body: "" });
  return await t.fetch(path, {
    headers: { "X-LendLoop-Signature": signature },
  });
}

const events = (t: TestBackend) =>
  t.run((ctx) => ctx.db.query("automationEvents").take(10));

describe.each(["/n8n/claim", "/n8n/event", "/n8n/reminder-status"])("%s", (path) => {
  it("rejects a request with no signature", async () => {
    const { t, key } = await scene();
    const response = await t.fetch(path, {
      method: "POST",
      body: JSON.stringify({ key }),
    });
    expect(response.status).toBe(401);
    expect(await events(t)).toEqual([]);
  });

  it("rejects the secret meant for the other direction", async () => {
    const { t, key } = await scene();
    const response = await post(t, path, { key }, testSecrets.outbound);
    expect(response.status).toBe(401);
    expect(await events(t)).toEqual([]);
  });

  it("rejects a signature made for another endpoint", async () => {
    const { t, key } = await scene();
    const body = JSON.stringify({ key });
    const signature = await signRequest(testSecrets.inbound, {
      method: "POST",
      path: "/n8n/other",
      body,
    });
    const response = await t.fetch(path, {
      method: "POST",
      body,
      headers: { "X-LendLoop-Signature": signature },
    });
    expect(response.status).toBe(401);
  });

  it.each([
    ["not JSON", "{"],
    ["null", "null"],
    ["missing the key", {}],
    ["a non-string key", { key: 7 }],
    ["an unknown kind of key", { key: "other:abc" }],
    ["a loan that doesn't exist", { key: "request_notified:abc" }],
  ])("answers 400 to a signed body that is %s", async (_, payload) => {
    const { t } = await scene();
    const response = await post(t, path, payload);
    expect(response.status).toBe(400);
    expect(await events(t)).toEqual([]);
  });

  it("rejects extra parts on a key", async () => {
    const { t, key } = await scene();
    expect((await post(t, path, { key: `${key}:again` })).status).toBe(400);
  });
});

describe("claim before send", () => {
  it("gives the claim to the first caller only", async () => {
    const { t, key, loanId } = await scene();
    expect(await claim(t, key)).toBe("claimed");
    expect(await claim(t, key)).toBe("in_progress");
    expect(await events(t)).toMatchObject([
      { loanId, kind: "request_notified", status: "claimed" },
    ]);
  });

  it("lets a claim be taken over only after 10 minutes", async () => {
    const { t, key } = await scene();
    await claim(t, key);
    vi.setSystemTime(Date.now() + 9 * MINUTE);
    expect(await claim(t, key)).toBe("in_progress");
    vi.setSystemTime(Date.now() + 2 * MINUTE);
    expect(await claim(t, key)).toBe("claimed");
    expect(await claim(t, key)).toBe("in_progress");
    expect(await events(t)).toHaveLength(1);
  });

  it("answers done when the request was already dealt with", async () => {
    const { t, ada, key, loanId } = await scene();
    await ada.mutation(api.loans.approve, { loanId });
    expect(await claim(t, key)).toBe("done");
    expect(await events(t)).toEqual([]);
  });

  it("never hands out a finished key again", async () => {
    const { t, key } = await scene();
    await claim(t, key);
    expect((await post(t, "/n8n/event", { key })).status).toBe(200);
    vi.setSystemTime(Date.now() + 60 * MINUTE);
    expect(await claim(t, key)).toBe("done");
  });
});

describe("recording the event", () => {
  it("is safe to repeat and shows up as loan activity", async () => {
    const { t, ada, key, loanId } = await scene();
    await claim(t, key);
    expect(await ada.query(api.loans.activity, { loanId })).toEqual([]);

    const sentAt = Date.now() + MINUTE;
    vi.setSystemTime(sentAt);
    expect((await post(t, "/n8n/event", { key })).status).toBe(200);
    vi.setSystemTime(sentAt + MINUTE);
    expect((await post(t, "/n8n/event", { key })).status).toBe(200);

    expect(await ada.query(api.loans.activity, { loanId })).toEqual([
      { kind: "request_notified", createdAt: sentAt },
    ]);
  });

  it("keeps each endpoint to its own kind of key", async () => {
    const { t, key, reminder } = await overdueScene();
    await claim(t, reminder);
    expect((await post(t, "/n8n/event", { key: reminder })).status).toBe(400);
    expect((await post(t, "/n8n/reminder-status", { key })).status).toBe(400);
    expect(await events(t)).toMatchObject([{ status: "claimed" }]);
  });

  it("refuses a key nobody claimed", async () => {
    const { t, key } = await scene();
    expect((await post(t, "/n8n/event", { key })).status).toBe(409);
    expect(await events(t)).toEqual([]);
  });
});

describe("GET /n8n/overdue", () => {
  it("rejects unsigned calls and the wrong secret", async () => {
    const { t } = await overdueScene();
    expect((await t.fetch("/n8n/overdue")).status).toBe(401);
    expect((await getOverdue(t, testSecrets.outbound)).status).toBe(401);
  });

  it("returns only what a reminder needs", async () => {
    const { t, loanId } = await overdueScene();
    const response = await getOverdue(t);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      runDate: "2027-03-10",
      loans: [
        {
          loanId,
          borrowerFirstName: "Ben",
          borrowerEmail: "ben@example.com",
          toolName: "Cordless drill",
          dueDate: "2027-03-07",
        },
      ],
    });
  });

  it.each([
    ["on its last day", "active", "2027-03-07T23:59:00Z", 0],
    ["the day after", "active", "2027-03-08T00:00:00Z", 1],
    ["never picked up", "approved", "2027-03-10T08:00:00Z", 0],
    ["already returned", "returned", "2027-03-10T08:00:00Z", 0],
  ] as const)("a loan %s", async (_, status, now, count) => {
    const { t, loanId } = await overdueScene();
    await t.run((ctx) => ctx.db.patch("loans", loanId, { status }));
    vi.setSystemTime(new Date(now));
    expect((await (await getOverdue(t)).json()).loans).toHaveLength(count);
  });
});

describe("reminders", () => {
  it("go out once per loan per day", async () => {
    const { t, ben, loanId, reminder } = await overdueScene();
    expect(await claim(t, reminder)).toBe("claimed");
    const done = await post(t, "/n8n/reminder-status", { key: reminder });
    expect(done.status).toBe(200);
    expect(await claim(t, reminder)).toBe("done");
    expect(await ben.query(api.loans.activity, { loanId })).toEqual([
      { kind: "reminder_sent", createdAt: Date.now() },
    ]);

    vi.setSystemTime(new Date("2027-03-11T08:00:00Z"));
    expect(await claim(t, `reminder:${loanId}:2027-03-11`)).toBe("claimed");
  });

  it("are skipped if the tool came back in the meantime", async () => {
    const { t, ada, loanId, reminder } = await overdueScene();
    await ada.mutation(api.loans.markReturned, { loanId });
    expect(await claim(t, reminder)).toBe("done");
    expect(await events(t)).toEqual([]);
  });

  it.each(["", ":2027-02-30", ":tomorrow", ":2027-03-10:x"])(
    "reject a key ending in '%s'",
    async (ending) => {
      const { t, loanId } = await overdueScene();
      const key = `reminder:${loanId}${ending}`;
      expect((await post(t, "/n8n/claim", { key })).status).toBe(400);
    },
  );
});

describe("failed workflows", () => {
  const failure = {
    key: "failed:42",
    workflow: "LendLoop: Send one reminder",
    node: "Email the borrower",
  };
  const report = (t: TestBackend, fields: object) =>
    post(t, "/n8n/event", { ...failure, ...fields });

  it("are recorded once, without showing the detail to people", async () => {
    const { t, ben, loanId } = await scene();
    expect((await report(t, { loanId })).status).toBe(200);
    expect((await report(t, { loanId })).status).toBe(200);
    expect(await events(t)).toMatchObject([
      {
        loanId,
        kind: "failed",
        status: "done",
        detail: "LendLoop: Send one reminder > Email the borrower",
      },
    ]);
    expect(await ben.query(api.loans.activity, { loanId })).toEqual([
      { kind: "failed", createdAt: expect.any(Number) },
    ]);
  });

  it.each([
    ["missing", {}],
    ["unknown", { loanId: "nope" }],
  ])("are kept even when the loan is %s", async (_, fields) => {
    const { t } = await scene();
    expect((await report(t, fields)).status).toBe(200);
    const [event] = await events(t);
    expect(event).toMatchObject({ kind: "failed" });
    expect(event.loanId).toBeUndefined();
  });

  it("reject a malformed key, and can't be claimed", async () => {
    const { t } = await scene();
    expect((await report(t, { key: "failed:" })).status).toBe(400);
    expect((await report(t, { key: "failed:4 2" })).status).toBe(400);
    expect((await post(t, "/n8n/claim", { key: "failed:42" })).status).toBe(400);
  });

  it("drop behind a later success in the loan's activity", async () => {
    const { t, ada, key, loanId } = await scene();
    await claim(t, key);
    await report(t, { loanId });
    vi.setSystemTime(Date.now() + MINUTE);
    await post(t, "/n8n/event", { key });
    const activity = await ada.query(api.loans.activity, { loanId });
    expect(activity.map(({ kind }) => kind)).toEqual([
      "request_notified",
      "failed",
    ]);
  });
});
