/**
 * Standard Webhooks signatures (https://www.standardwebhooks.com/), both ways.
 *
 *   signed content = `${webhook-id}.${webhook-timestamp}.${rawBody}`
 *   webhook-signature: "v1,<base64 HMAC-SHA256>" (space-separated list during rotation)
 *   secret: "whsec_<base64 bytes>"
 *
 * Pure WebCrypto: runs in the Convex runtime, Node and the edge test runtime.
 * Reads no env vars; callers pass secrets in.
 */

export const TOLERANCE_SECONDS = 5 * 60;

const encoder = new TextEncoder();

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** "whsec_<base64>" → key bytes. Throws on a malformed secret (a config error, not a request error). */
export function decodeSecret(secret: string): Uint8Array<ArrayBuffer> {
  const raw = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  const bytes = base64ToBytes(raw);
  if (bytes.length < 24) throw new Error("Webhook secret is too short: use at least 24 random bytes (openssl rand -base64 32).");
  return bytes;
}

async function hmac(secret: string, content: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", decodeSecret(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(content)));
}

/** Constant-time comparison: the time taken doesn't depend on where the bytes differ. */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export interface WebhookHeaders {
  "webhook-id": string;
  "webhook-timestamp": string;
  "webhook-signature": string;
}

/** Signs one delivery attempt. Call it per attempt so the timestamp is always fresh. */
export async function signWebhook(secret: string, id: string, body: string, nowSeconds: number): Promise<WebhookHeaders> {
  const timestamp = String(Math.floor(nowSeconds));
  const signature = await hmac(secret, `${id}.${timestamp}.${body}`);
  return { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${bytesToBase64(signature)}` };
}

export type VerifyResult =
  | { ok: true; webhookId: string; timestamp: number }
  | { ok: false; reason: "missing_headers" | "bad_timestamp" | "stale" | "bad_signature" };

/**
 * Verifies a request against any of `secrets` (current and previous, for
 * rotation) and any `v1` signature in the header. The timestamp must be within
 * ±5 minutes, and the id is part of the signed content, so replays with a new
 * timestamp or a new id don't verify.
 */
export async function verifyWebhook(args: {
  secrets: string[];
  headers: { id: string | null; timestamp: string | null; signature: string | null };
  body: string;
  nowSeconds: number;
  toleranceSeconds?: number;
}): Promise<VerifyResult> {
  const { id, timestamp, signature } = args.headers;
  if (!id || !timestamp || !signature) return { ok: false, reason: "missing_headers" };
  if (!/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: "bad_timestamp" };
  const ts = Number(timestamp);
  if (Math.abs(args.nowSeconds - ts) > (args.toleranceSeconds ?? TOLERANCE_SECONDS)) return { ok: false, reason: "stale" };

  const candidates: Uint8Array[] = [];
  for (const part of signature.split(" ")) {
    const [version, value] = part.split(",", 2);
    if (version !== "v1" || !value) continue;
    try {
      candidates.push(base64ToBytes(value));
    } catch {
      // Not base64: can't match; keep checking the others.
    }
  }
  if (candidates.length === 0) return { ok: false, reason: "bad_signature" };

  const content = `${id}.${timestamp}.${args.body}`;
  let matched = false;
  for (const secret of args.secrets) {
    const expected = await hmac(secret, content);
    // Check every candidate without returning early, so timing doesn't say which one matched.
    for (const candidate of candidates) matched = timingSafeEqual(expected, candidate) || matched;
  }
  return matched ? { ok: true, webhookId: id, timestamp: ts } : { ok: false, reason: "bad_signature" };
}

/** Hex SHA-256, used to compare write-back bodies for idempotency (same key + different body → 422). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}
