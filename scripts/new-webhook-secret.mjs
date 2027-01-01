#!/usr/bin/env node
/**
 * Generates one webhook secret in the two forms LendLoop needs.
 *
 * Standard Webhooks keys are the base64-decoded bytes after "whsec_". n8n's
 * Crypto node uses its credential as a UTF-8 string key, so the key bytes must
 * be printable text for both sides to agree. We use 64 hex characters
 * (256 bits of randomness):
 *
 *   n8n Crypto credential "Hmac Secret"  → the hex text
 *   Convex env var                       → "whsec_" + base64(hex text)
 *
 * Both produce the same HMAC key, and the Convex value is a normal whsec_ secret.
 */
import { randomBytes } from "node:crypto";

const name = process.argv[2] ?? "SECRET";
const text = randomBytes(32).toString("hex");
const whsec = `whsec_${Buffer.from(text, "utf8").toString("base64")}`;

console.log(`# ${name}`);
console.log(`n8n credential (Hmac Secret): ${text}`);
console.log(`Convex:  npx convex env set ${name} '${whsec}'`);
