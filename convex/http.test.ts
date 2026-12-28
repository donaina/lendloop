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
const events = (t: TestBackend) =>
  t.run((ctx) => ctx.db.query("automationEvents").take(10));

describe.each(["/n8n/claim", "/n8n/event"])("%s", (path) => {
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

  it("refuses a key nobody claimed", async () => {
    const { t, key } = await scene();
    expect((await post(t, "/n8n/event", { key })).status).toBe(409);
    expect(await events(t)).toEqual([]);
  });
});
