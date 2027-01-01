/**
 * n8n → Convex endpoints (Workflow B and C). Routed in convex/http.ts.
 * Each one: verified signature (builder) → whitelisted, validated fields →
 * one internal function. Nothing else from the body is read (no mass assignment).
 */
import { v } from "convex/values";
import { recordAutomationError, recordReminderStatus, type WriteBackResult } from "../application/automation/writeBacks";
import { listDueReminders } from "../application/reminders/dueReminders";
import { isIsoDate, parseIsoDate, type IsoDate } from "../domain/isoDate";
import { sha256Hex } from "../infrastructure/crypto/webhookSignature";
import { internal } from "../_generated/api";
import { makeDeps, makeReadDeps } from "../lib/container";
import { internalMutation, internalQuery, json, signedHttpAction } from "./_builders";

// ── Internal functions (the only things the HTTP handlers call) ─────────────

export const dueReminders = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => listDueReminders(makeReadDeps(ctx), parseIsoDate(args.today, "today")),
});

export const reminderStatus = internalMutation({
  args: {
    webhookId: v.string(),
    reminderKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    channel: v.optional(v.string()),
    error: v.optional(v.string()),
    payloadHash: v.string(),
  },
  handler: async (ctx, args): Promise<WriteBackResult> => recordReminderStatus(makeDeps(ctx), args),
});

export const automationError = internalMutation({
  args: {
    webhookId: v.string(),
    workflow: v.string(),
    node: v.optional(v.string()),
    executionId: v.optional(v.string()),
    message: v.string(),
    loanId: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<WriteBackResult> => recordAutomationError(makeDeps(ctx), args),
});

// ── Field validation (hand-rolled: tiny, explicit whitelists) ────────────────

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const str = (o: Obj, k: string, max: number): string | undefined | null => {
  const value = o[k];
  if (value === undefined || value === null) return undefined;
  return typeof value === "string" && value.length <= max ? value : null; // null = invalid
};

const STATUS_CODE: Record<WriteBackResult, number> = { recorded: 200, duplicate: 200, conflict: 422, unknown_loan: 400 };
const MESSAGE: Record<WriteBackResult, string> = {
  recorded: "recorded",
  duplicate: "already recorded",
  conflict: "reminderKey already recorded with a different body",
  unknown_loan: "Unknown reminderKey",
};
const respond = (result: WriteBackResult) =>
  json(STATUS_CODE[result], result === "conflict" || result === "unknown_loan" ? { error: MESSAGE[result] } : { ok: true, result: MESSAGE[result] });

// ── HTTP handlers ────────────────────────────────────────────────────────────

/**
 * POST /api/due-reminders  body: {} or { "today": "YYYY-MM-DD" }
 * Read-only, so a replay is harmless; `today` defaults to the server's UTC day
 * and may be passed so a missed run can be replayed for that day.
 */
export const dueRemindersHttp = signedHttpAction(async (ctx, { body }) => {
  if (!isObj(body)) return json(400, { error: "Body must be a JSON object" });
  const requested = body.today;
  if (requested !== undefined && (typeof requested !== "string" || !isIsoDate(requested))) {
    return json(400, { error: "today must be YYYY-MM-DD" });
  }
  const today = (requested as IsoDate | undefined) ?? (new Date().toISOString().slice(0, 10) as IsoDate);
  const reminders = await ctx.runQuery(internal.presentation.automation.dueReminders, { today });
  return json(200, { today, reminders });
});

/** POST /api/reminder-status  body: { reminderKey, status: "sent"|"failed", channel?, error? } */
export const reminderStatusHttp = signedHttpAction(async (ctx, { body, webhookId }) => {
  if (!isObj(body)) return json(400, { error: "Body must be a JSON object" });
  const reminderKey = str(body, "reminderKey", 100);
  const status = body.status;
  const channel = str(body, "channel", 40);
  const error = str(body, "error", 1000);
  if (!reminderKey || (status !== "sent" && status !== "failed") || channel === null || error === null) {
    return json(400, { error: "Expected { reminderKey, status: 'sent'|'failed', channel?, error? }" });
  }
  // Hash only the whitelisted fields, in a fixed order, so key order or extra fields don't matter.
  const payloadHash = await sha256Hex(JSON.stringify([reminderKey, status, channel ?? null, error ?? null]));
  const result = await ctx.runMutation(internal.presentation.automation.reminderStatus, {
    webhookId,
    reminderKey,
    status,
    channel,
    error,
    payloadHash,
  });
  return respond(result);
});

/** POST /api/automation-error  body: { workflow, message, node?, executionId?, loanId? } */
export const automationErrorHttp = signedHttpAction(async (ctx, { body, webhookId }) => {
  if (!isObj(body)) return json(400, { error: "Body must be a JSON object" });
  const workflow = str(body, "workflow", 120);
  const message = str(body, "message", 2000);
  const node = str(body, "node", 120);
  const executionId = str(body, "executionId", 64);
  const loanId = str(body, "loanId", 64);
  if (!workflow || !message || node === null || executionId === null || loanId === null) {
    return json(400, { error: "Expected { workflow, message, node?, executionId?, loanId? }" });
  }
  const result = await ctx.runMutation(internal.presentation.automation.automationError, {
    webhookId,
    workflow,
    message,
    node,
    executionId,
    loanId,
  });
  return respond(result);
});
