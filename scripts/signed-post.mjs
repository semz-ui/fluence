#!/usr/bin/env node
/**
 * Sends a Standard Webhooks-signed POST to a LendLoop endpoint, the same way
 * n8n does. For local testing and the README walkthrough.
 *
 *   CONVEX_INBOUND_SECRET=whsec_… node scripts/signed-post.mjs /api/due-reminders '{}'
 *
 * Base URL: CONVEX_SITE_URL, else NEXT_PUBLIC_CONVEX_SITE_URL from the environment.
 * Flags: --tamper (change the body after signing), --stale (timestamp 10 min ago).
 */
import { webcrypto as crypto } from "node:crypto";

const [path, body = "{}", ...flags] = process.argv.slice(2);
const secret = process.env.CONVEX_INBOUND_SECRET;
const base = process.env.CONVEX_SITE_URL ?? process.env.NEXT_PUBLIC_CONVEX_SITE_URL;
if (!path || !secret || !base) {
  console.error("Usage: CONVEX_INBOUND_SECRET=whsec_… CONVEX_SITE_URL=… node scripts/signed-post.mjs <path> [json] [--tamper] [--stale]");
  process.exit(2);
}

const id = `msg_${crypto.randomUUID()}`;
const timestamp = String(Math.floor(Date.now() / 1000) - (flags.includes("--stale") ? 600 : 0));
const key = await crypto.subtle.importKey(
  "raw",
  Buffer.from(secret.replace(/^whsec_/, ""), "base64"),
  { name: "HMAC", hash: "SHA-256" },
  false,
  ["sign"],
);
const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`));
const sent = flags.includes("--tamper") ? body.replace(/}$/, ',"x":1}') : body;

const res = await fetch(new URL(path, base), {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "webhook-id": id,
    "webhook-timestamp": timestamp,
    "webhook-signature": `v1,${Buffer.from(mac).toString("base64")}`,
  },
  body: sent,
});
console.log(res.status, await res.text());
