import { describe, expect, it } from "vitest";
import { sha256Hex, signWebhook, verifyWebhook } from "../../convex/infrastructure/crypto/webhookSignature";

// Published test vector (Standard Webhooks / Svix reference libraries).
const SPEC = {
  secret: "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw",
  id: "msg_p5jXN8AQM9LWM0D4loKWxJek",
  timestamp: 1614265330,
  body: '{"test": 2432232314}',
  signature: "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
};

const secret = "whsec_" + btoa("a".repeat(32));
const other = "whsec_" + btoa("b".repeat(32));
const now = 1_800_000_000;

async function signed(body = '{"a":1}', id = "evt_1", at = now, key = secret) {
  const h = await signWebhook(key, id, body, at);
  return { id: h["webhook-id"], timestamp: h["webhook-timestamp"], signature: h["webhook-signature"] };
}

describe("Standard Webhooks signatures", () => {
  it("matches the spec's test vector", async () => {
    const h = await signWebhook(SPEC.secret, SPEC.id, SPEC.body, SPEC.timestamp);
    expect(h["webhook-signature"]).toBe(SPEC.signature);
    const result = await verifyWebhook({
      secrets: [SPEC.secret],
      headers: { id: SPEC.id, timestamp: String(SPEC.timestamp), signature: SPEC.signature },
      body: SPEC.body,
      nowSeconds: SPEC.timestamp,
    });
    expect(result.ok).toBe(true);
  });

  it("round-trips", async () => {
    expect(await verifyWebhook({ secrets: [secret], headers: await signed(), body: '{"a":1}', nowSeconds: now })).toMatchObject({ ok: true, webhookId: "evt_1" });
  });

  it("rejects a tampered body, id or timestamp", async () => {
    const h = await signed();
    expect((await verifyWebhook({ secrets: [secret], headers: h, body: '{"a":2}', nowSeconds: now })).ok).toBe(false);
    expect((await verifyWebhook({ secrets: [secret], headers: { ...h, id: "evt_2" }, body: '{"a":1}', nowSeconds: now })).ok).toBe(false);
    expect((await verifyWebhook({ secrets: [secret], headers: { ...h, timestamp: String(now + 1) }, body: '{"a":1}', nowSeconds: now })).ok).toBe(false);
  });

  it("rejects timestamps outside ±5 minutes, accepts inside", async () => {
    const h = await signed();
    expect(await verifyWebhook({ secrets: [secret], headers: h, body: '{"a":1}', nowSeconds: now + 301 })).toEqual({ ok: false, reason: "stale" });
    expect(await verifyWebhook({ secrets: [secret], headers: h, body: '{"a":1}', nowSeconds: now - 301 })).toEqual({ ok: false, reason: "stale" });
    expect((await verifyWebhook({ secrets: [secret], headers: h, body: '{"a":1}', nowSeconds: now + 299 })).ok).toBe(true);
  });

  it("supports rotation: any listed secret, any v1 signature in the header", async () => {
    const h = await signed('{"a":1}', "evt_1", now, other);
    expect((await verifyWebhook({ secrets: [secret], headers: h, body: '{"a":1}', nowSeconds: now })).ok).toBe(false);
    expect((await verifyWebhook({ secrets: [secret, other], headers: h, body: '{"a":1}', nowSeconds: now })).ok).toBe(true);
    const both = { ...h, signature: `v1,AAAA ${h.signature} v2,ignored` };
    expect((await verifyWebhook({ secrets: [other], headers: both, body: '{"a":1}', nowSeconds: now })).ok).toBe(true);
  });

  it("rejects missing or malformed headers", async () => {
    const h = await signed();
    expect((await verifyWebhook({ secrets: [secret], headers: { ...h, signature: null }, body: "", nowSeconds: now })).ok).toBe(false);
    expect(await verifyWebhook({ secrets: [secret], headers: { ...h, timestamp: "12abc" }, body: '{"a":1}', nowSeconds: now })).toEqual({ ok: false, reason: "bad_timestamp" });
    expect(await verifyWebhook({ secrets: [secret], headers: { ...h, signature: "v1,%%%" }, body: '{"a":1}', nowSeconds: now })).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("refuses weak secrets", async () => {
    await expect(signWebhook("whsec_" + btoa("short"), "x", "{}", now)).rejects.toThrow(/too short/);
  });

  it("hashes bodies for idempotency", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
