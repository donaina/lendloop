/**
 * Signatures for every call between Convex and n8n:
 *
 *   X-LendLoop-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256>
 *
 * The digest covers "t.METHOD.path.body". `path` includes any query string and
 * `body` is the raw text, empty for GET. Web Crypto only: Convex's own runtime
 * has no Node `crypto`.
 */
export const SIGNATURE_HEADER = "X-LendLoop-Signature";
const MAX_CLOCK_DIFFERENCE_SECONDS = 5 * 60;

export type SignedParts = { method: string; path: string; body: string };

const encoder = new TextEncoder();
const nowSeconds = () => Math.floor(Date.now() / 1000);

async function importSecret(secret: string, usage: "sign" | "verify") {
  if (secret === "") throw new Error("Signing secret is empty");
  return await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

const signedText = (timestamp: string, { method, path, body }: SignedParts) =>
  encoder.encode(`${timestamp}.${method}.${path}.${body}`);

export async function signRequest(
  secret: string,
  parts: SignedParts,
): Promise<string> {
  const timestamp = String(nowSeconds());
  const digest = await crypto.subtle.sign(
    "HMAC",
    await importSecret(secret, "sign"),
    signedText(timestamp, parts),
  );
  const hex = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `t=${timestamp},v1=${hex}`;
}

export async function verifyRequest(
  secret: string,
  header: string | null,
  parts: SignedParts,
): Promise<boolean> {
  const key = await importSecret(secret, "verify");
  const match = header?.match(/^t=(\d{1,12}),v1=([0-9a-f]{64})$/);
  if (!match) return false;
  const [, timestamp, hex] = match;
  if (
    Math.abs(nowSeconds() - Number(timestamp)) > MAX_CLOCK_DIFFERENCE_SECONDS
  ) {
    return false;
  }
  const digest = Uint8Array.from(hex.match(/../g)!, (pair) =>
    parseInt(pair, 16),
  );
  // subtle.verify compares in constant time.
  return await crypto.subtle.verify(
    "HMAC",
    key,
    digest,
    signedText(timestamp, parts),
  );
}
