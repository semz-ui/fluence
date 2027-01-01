/**
 * Delivery of outbox rows to n8n (Workflow A). Internal only.
 *
 *   deliver (action) ─► claim (mutation) ─► sign + POST ─► recordAttempt (mutation)
 *
 * Scheduled actions run at most once and are never retried by Convex, so this
 * loop owns retries: recordAttempt re-schedules with backoff, and the sweep cron
 * catches anything whose scheduled run never happened.
 */
import { v } from "convex/values";
import { claimDelivery, recordAttempt as recordAttemptUseCase, sweepOutbox } from "../application/delivery/delivery";
import { REQUEST_TIMEOUT_MS, parseRetryAfter, type AttemptResult } from "../application/delivery/retryPolicy";
import { pruneWebhookReceipts } from "../application/automation/writeBacks";
import { signWebhook } from "../infrastructure/crypto/webhookSignature";
import { internal } from "../_generated/api";
import { env } from "../_generated/server";
import { makeDeps } from "../lib/container";
import { internalAction, internalMutation } from "./_builders";

const attemptResult = v.union(
  v.object({ kind: v.literal("response"), status: v.number(), retryAfterSeconds: v.optional(v.number()) }),
  v.object({ kind: v.literal("network"), message: v.string() }),
  v.object({ kind: v.literal("not_configured") }),
);

export const claim = internalMutation({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => claimDelivery(makeDeps(ctx), outboxId),
});

export const recordAttempt = internalMutation({
  args: { outboxId: v.id("outbox"), result: attemptResult },
  handler: async (ctx, { outboxId, result }) => recordAttemptUseCase(makeDeps(ctx), outboxId, result),
});

export const deliver = internalAction({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const claimed = await ctx.runMutation(internal.presentation.outbox.claim, { outboxId });
    if (!claimed.claimed) return;

    const result = await post(claimed.eventId, claimed.body);
    await ctx.runMutation(internal.presentation.outbox.recordAttempt, { outboxId, result });
  },
});

/** One attempt. Signed now, so a retry an hour later still has a fresh timestamp. */
async function post(eventId: string, body: string): Promise<AttemptResult> {
  const url = env.N8N_WEBHOOK_URL;
  const secret = env.N8N_INBOUND_SECRET;
  if (!url || !secret) return { kind: "not_configured" };
  try {
    const headers = await signWebhook(secret, eventId, body, Date.now() / 1000);
    const response = await fetch(url, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json", "user-agent": "LendLoop-Webhooks/1" },
      body,
      redirect: "manual", // a 3xx is a misconfiguration, not something to follow with a signed body
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    await response.body?.cancel(); // n8n's reply body isn't used
    return {
      kind: "response",
      status: response.status,
      retryAfterSeconds: parseRetryAfter(response.headers.get("retry-after"), Date.now()),
    };
  } catch (error) {
    return { kind: "network", message: error instanceof Error ? error.message : "request failed" };
  }
}

/** Every minute (convex/crons.ts). */
export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => sweepOutbox(makeDeps(ctx)),
});

/** Daily (convex/crons.ts): webhook-ids only need keeping past every sender's retry horizon. */
export const pruneReceipts = internalMutation({
  args: {},
  handler: async (ctx) => pruneWebhookReceipts(makeDeps(ctx)),
});
