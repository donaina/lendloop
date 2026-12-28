import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signRequest, verifyRequest } from "./lib/signing";

const now = 1_800_000_000;
const secret = "test-secret";
const request = {
  method: "POST",
  path: "/n8n/claim?x=1",
  body: '{"key":"é"}',
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now * 1000);
});
afterEach(() => {
  vi.useRealTimers();
});

const verify = (
  header: string | null,
  changes: Partial<typeof request> = {},
  key = secret,
) => verifyRequest(key, header, { ...request, ...changes });

describe("request signatures", () => {
  it("match a digest made independently with openssl", async () => {
    expect(await signRequest(secret, request)).toBe(
      `t=${now},v1=262b4db4c71bb0fd63f13dac09a2e3a6b7b5c431f551980703e6f6a321bd8f6c`,
    );
  });

  it("are accepted when nothing has changed", async () => {
    expect(await verify(await signRequest(secret, request))).toBe(true);
  });

  it.each([
    ["method", { method: "GET" }],
    ["path", { path: "/n8n/event?x=1" }],
    ["query string", { path: "/n8n/claim?x=2" }],
    ["body", { body: '{"key":"e"}' }],
  ])("are rejected when the %s changes", async (_, changes) => {
    const header = await signRequest(secret, request);
    expect(await verify(header, changes)).toBe(false);
  });

  it("are rejected when made with another secret", async () => {
    const header = await signRequest("other-secret", request);
    expect(await verify(header)).toBe(false);
  });

  it("are rejected when the timestamp is swapped for a fresh one", async () => {
    const header = await signRequest(secret, request);
    vi.setSystemTime((now + 60) * 1000);
    expect(await verify(header.replace(`${now}`, `${now + 60}`))).toBe(false);
  });

  it.each([
    [300, true],
    [301, false],
    [-300, true],
    [-301, false],
  ])("checked %i seconds later: accepted = %s", async (offset, accepted) => {
    const header = await signRequest(secret, request);
    vi.setSystemTime((now + offset) * 1000);
    expect(await verify(header)).toBe(accepted);
  });

  it.each([
    ["missing", null],
    ["empty", ""],
    ["without a digest", `t=${now}`],
    ["with a short digest", `t=${now},v1=abcd`],
    ["with a non-hex digest", `t=${now},v1=${"z".repeat(64)}`],
    ["with a non-numeric time", `t=soon,v1=${"a".repeat(64)}`],
  ])("are rejected when the header is %s", async (_, header) => {
    expect(await verify(header)).toBe(false);
  });

  it("never pass when the secret is empty", async () => {
    await expect(signRequest("", request)).rejects.toThrow();
    const header = await signRequest(secret, request);
    await expect(verify(header, {}, "")).rejects.toThrow();
  });
});
