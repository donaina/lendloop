import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { verifyRequest } from "./lib/signing";
import {
  addTool,
  freezeTime,
  setup,
  signIn,
  stubIntegrationEnv,
  type TestBackend,
  testSecrets,
  testWebhookUrl,
} from "./test.helpers";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const dates = { startDate: "2027-03-05", endDate: "2027-03-07" };
const n8n = vi.fn<typeof fetch>();
const reply = (status: number) => async () => new Response(null, { status });

beforeEach(() => {
  freezeTime("2027-03-01");
  stubIntegrationEnv();
  n8n.mockReset().mockImplementation(reply(200));
  vi.stubGlobal("fetch", n8n);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function requestLoan() {
  const t = setup();
  const ada = await signIn(t, "Ada Obi");
  const ben = await signIn(t, "Ben Cole");
  const toolId = await addTool(ada);
  const loanId = await ben.mutation(api.loans.request, { toolId, ...dates });
  return { t, ada, ben, toolId, loanId };
}

const rows = (t: TestBackend) =>
  t.run((ctx) => ctx.db.query("webhookOutbox").take(10));

async function advance(t: TestBackend, ms: number) {
  vi.advanceTimersByTime(ms);
  await t.finishInProgressScheduledFunctions();
}

describe("queueing a notification", () => {
  it("writes one pending row with only the fields n8n needs", async () => {
    const { t, loanId } = await requestLoan();
    const [row, ...others] = await rows(t);
    expect(others).toEqual([]);
    expect(row).toMatchObject({
      loanId,
      event: "loan.requested",
      status: "pending",
      attempts: 0,
    });
    expect(JSON.parse(row.payload)).toEqual({
      event: "loan.requested",
      loanId,
      toolName: "Cordless drill",
      ...dates,
      ownerFirstName: "Ada",
      ownerEmail: "ada@example.com",
      borrowerFirstName: "Ben",
    });
  });

  it("writes nothing when the request is refused", async () => {
    const { t, ada, toolId } = await requestLoan();
    await expect(
      ada.mutation(api.loans.request, { toolId, ...dates }),
    ).rejects.toThrow("OWN_TOOL");
    expect(await rows(t)).toHaveLength(1);
  });
});

describe("delivery", () => {
  it("sends the stored payload, signed, and marks the row sent", async () => {
    const { t } = await requestLoan();
    await advance(t, SECOND);

    expect(n8n).toHaveBeenCalledOnce();
    const [url, init] = n8n.mock.calls[0];
    const [row] = await rows(t);
    expect(url).toBe(testWebhookUrl);
    expect(init?.body).toBe(row.payload);
    const header = new Headers(init?.headers).get("X-LendLoop-Signature");
    const signed = {
      method: "POST",
      path: "/webhook/lendloop-request",
      body: row.payload,
    };
    expect(await verifyRequest(testSecrets.outbound, header, signed)).toBe(true);
    expect(await verifyRequest(testSecrets.inbound, header, signed)).toBe(false);
    expect(row).toMatchObject({ status: "sent", attempts: 1 });
  });

  it("does not send again once sent", async () => {
    const { t } = await requestLoan();
    await advance(t, SECOND);
    await advance(t, 200 * MINUTE);
    expect(n8n).toHaveBeenCalledOnce();
  });

  it("retries after 1, 5, 25 and 125 minutes, then goes dead", async () => {
    n8n.mockImplementation(reply(503));
    const { t } = await requestLoan();
    await advance(t, SECOND);
    expect(n8n).toHaveBeenCalledTimes(1);

    for (const [index, wait] of [1, 5, 25, 125].entries()) {
      await advance(t, wait * MINUTE - 10 * SECOND);
      expect(n8n).toHaveBeenCalledTimes(index + 1);
      expect((await rows(t))[0].status).toBe("pending");
      await advance(t, 10 * SECOND);
      expect(n8n).toHaveBeenCalledTimes(index + 2);
    }

    expect((await rows(t))[0]).toMatchObject({
      status: "dead",
      attempts: 5,
      lastError: "n8n answered 503",
    });
    await advance(t, 1000 * MINUTE);
    expect(n8n).toHaveBeenCalledTimes(5);
  });

  it("recovers when a later attempt works", async () => {
    n8n.mockImplementationOnce(async () => {
      throw new TypeError("connect ECONNREFUSED 127.0.0.1:5678");
    });
    const { t } = await requestLoan();
    await advance(t, SECOND);
    expect((await rows(t))[0]).toMatchObject({
      status: "pending",
      lastError: "Could not reach n8n",
    });
    await advance(t, MINUTE);
    expect((await rows(t))[0]).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("still retries when the sender dies mid-attempt", async () => {
    const { t } = await requestLoan();
    const [row] = await rows(t);
    // The attempt is recorded, then nothing reports back.
    await t.mutation(internal.outbox.beginAttempt, {
      outboxId: row._id,
      attempt: 1,
    });
    await advance(t, SECOND);
    expect(n8n).not.toHaveBeenCalled();
    await advance(t, MINUTE);
    expect((await rows(t))[0]).toMatchObject({ status: "sent", attempts: 2 });
  });

  it("goes dead when the sender dies on the last attempt", async () => {
    const { t } = await requestLoan();
    const [row] = await rows(t);
    await t.run((ctx) =>
      ctx.db.patch("webhookOutbox", row._id, { attempts: 4 }),
    );
    await t.mutation(internal.outbox.beginAttempt, {
      outboxId: row._id,
      attempt: 5,
    });
    await advance(t, 5 * MINUTE);
    expect((await rows(t))[0]).toMatchObject({ status: "dead", attempts: 5 });
    expect(n8n).not.toHaveBeenCalled();
  });
});

describe("dead rows", () => {
  it("can be listed and sent again by an operator", async () => {
    n8n.mockImplementation(reply(500));
    const { t, loanId } = await requestLoan();
    await advance(t, SECOND);
    for (const wait of [1, 5, 25, 125]) await advance(t, wait * MINUTE);

    const [dead] = await t.query(internal.outbox.listDead);
    expect(dead).toMatchObject({ loanId, lastError: "n8n answered 500" });
    expect(dead).not.toHaveProperty("payload");

    n8n.mockImplementation(reply(200));
    await t.mutation(internal.outbox.requeue, { outboxId: dead._id });
    await advance(t, SECOND);
    expect((await rows(t))[0]).toMatchObject({ status: "sent", attempts: 1 });
    expect(await t.query(internal.outbox.listDead)).toEqual([]);
  });

  it("are the only ones that can be requeued", async () => {
    const { t } = await requestLoan();
    const [row] = await rows(t);
    await expect(
      t.mutation(internal.outbox.requeue, { outboxId: row._id }),
    ).rejects.toThrow("Only dead rows");
  });
});
