import { defineApp } from "convex/server";
import { v } from "convex/values";

/**
 * Environment the backend expects, validated at deploy time and typed as
 * `env` from ./_generated/server. Set values with `npx convex env set NAME value`.
 * Secrets live only here (Convex) and in n8n credentials, never in the repo.
 *
 * The n8n settings are optional so the app runs before n8n exists: deliveries
 * then retry with backoff and end up "failed" (visible to admins), and the
 * inbound endpoints answer 503.
 */
const app = defineApp({
  env: {
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    /** Workflow A's production webhook URL, e.g. https://<tunnel>/webhook/loan-event */
    N8N_WEBHOOK_URL: v.optional(v.string()),
    /** Convex → n8n signing secret (whsec_…). n8n holds the same value in a Crypto credential. */
    N8N_INBOUND_SECRET: v.optional(v.string()),
    /** n8n → Convex verification secret (whsec_…). A different value from the one above. */
    CONVEX_INBOUND_SECRET: v.optional(v.string()),
    /** Previous inbound secret, accepted during a rotation; remove once n8n uses the new one. */
    CONVEX_INBOUND_SECRET_PREVIOUS: v.optional(v.string()),
  },
});

export default app;
