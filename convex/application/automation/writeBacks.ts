/**
 * n8n → Convex write-backs. Both are idempotent:
 * - a replayed webhook-id is a no-op (WebhookReceipts);
 * - a reminder status is recorded once per reminderKey. Same body again → no-op;
 *   a different body → conflict (422), except "failed" may be upgraded to "sent"
 *   when n8n's retry succeeds.
 */
import type { LoanId } from "../../domain/ids";
import { isIsoDate } from "../../domain/isoDate";
import type { AutomationEventRepo, Clock, LoanReader, WebhookReceipts } from "../ports";

export type WriteBackResult = "recorded" | "duplicate" | "conflict" | "unknown_loan";

export const DETAIL_MAX = 500;

export interface ReminderStatusInput {
  webhookId: string;
  reminderKey: string;
  status: "sent" | "failed";
  channel?: string;
  error?: string;
  /** sha256 of the canonical body, computed by the HTTP layer. */
  payloadHash: string;
}

/** "<loanId>:<YYYY-MM-DD>" → parts, or null. */
export function parseReminderKey(key: string): { loanId: LoanId; day: string } | null {
  const i = key.lastIndexOf(":");
  if (i <= 0) return null;
  const loanId = key.slice(0, i);
  const day = key.slice(i + 1);
  // Shape check only; the repository normalizes the id against the table.
  return /^[A-Za-z0-9_]{1,64}$/.test(loanId) && isIsoDate(day) ? { loanId: loanId as LoanId, day } : null;
}

export async function recordReminderStatus(
  deps: { automation: AutomationEventRepo; loans: LoanReader; receipts: WebhookReceipts; clock: Clock },
  input: ReminderStatusInput,
): Promise<WriteBackResult> {
  if (await deps.receipts.seen(input.webhookId)) return "duplicate";

  const parsed = parseReminderKey(input.reminderKey);
  if (!parsed || !(await deps.loans.get(parsed.loanId))) return "unknown_loan";

  const now = deps.clock.now();
  const entry = {
    loanId: parsed.loanId,
    type: input.status === "sent" ? ("reminder_sent" as const) : ("reminder_failed" as const),
    idempotencyKey: input.reminderKey,
    payloadHash: input.payloadHash,
    channel: input.channel?.slice(0, 40) ?? null,
    detail: input.error?.slice(0, DETAIL_MAX) ?? null,
    createdAt: now,
  };

  const existing = await deps.automation.findByKey(input.reminderKey);
  if (existing) {
    if (existing.payloadHash === input.payloadHash) {
      await deps.receipts.record(input.webhookId, now);
      return "duplicate";
    }
    if (!(existing.type === "reminder_failed" && input.status === "sent")) return "conflict";
    await deps.automation.replace(existing.id, entry);
  } else {
    await deps.automation.insert(entry);
  }
  await deps.receipts.record(input.webhookId, now);
  return "recorded";
}

export interface AutomationErrorInput {
  webhookId: string;
  workflow: string;
  node?: string;
  executionId?: string;
  message: string;
  loanId?: string;
}

/** Records an n8n failure so admins see it in the app. IDs and messages only. */
export async function recordAutomationError(
  deps: { automation: AutomationEventRepo; loans: LoanReader; receipts: WebhookReceipts; clock: Clock },
  input: AutomationErrorInput,
): Promise<WriteBackResult> {
  if (await deps.receipts.seen(input.webhookId)) return "duplicate";
  const key = input.executionId ? `n8n-execution:${input.executionId}` : `webhook:${input.webhookId}`;
  const now = deps.clock.now();
  if (await deps.automation.findByKey(key)) {
    await deps.receipts.record(input.webhookId, now);
    return "duplicate";
  }
  const loan = input.loanId ? await deps.loans.get(input.loanId as LoanId) : null;
  const where = [input.workflow, input.node].filter(Boolean).join(" › ");
  await deps.automation.insert({
    loanId: loan?.id ?? null,
    type: "automation_error",
    idempotencyKey: key,
    payloadHash: null,
    channel: "n8n",
    detail: `${where}: ${input.message}`.slice(0, DETAIL_MAX),
    createdAt: now,
  });
  await deps.receipts.record(input.webhookId, now);
  return "recorded";
}

/** Receipts must outlive every sender's retry horizon; n8n's retries finish well inside a day. */
export const RECEIPT_RETENTION_MS = 7 * 24 * 60 * 60_000;

export async function pruneWebhookReceipts(deps: { receipts: WebhookReceipts; clock: Clock }): Promise<number> {
  return deps.receipts.prune(deps.clock.now() - RECEIPT_RETENTION_MS, 500);
}
