/**
 * The outbox delivery loop (PLAN.md §3.3):
 *
 *   claim (mutation) → sign + POST (action) → recordAttempt (mutation)
 *
 * Each step is its own transaction. The lease makes a crashed or slow attempt
 * safe: once it expires, the sweep hands the row out again. n8n dedupes on the
 * webhook-id (the eventId), so a repeat after a lost response is harmless.
 */
import type {
  AutomationEventRepo,
  Clock,
  DeliveryScheduler,
  LoanReader,
  OutboxRepo,
  ToolReader,
  UserReader,
} from "../ports";
import { buildLoanEventPayload } from "./loanEventPayload";
import { LEASE_MS, decide, type AttemptResult } from "./retryPolicy";

export type Claim = { claimed: true; eventId: string; body: string } | { claimed: false };

export async function claimDelivery(
  deps: { outbox: OutboxRepo; loans: LoanReader; tools: ToolReader; users: UserReader; clock: Clock },
  outboxId: string,
): Promise<Claim> {
  const row = await deps.outbox.get(outboxId);
  const now = deps.clock.now();
  const claimable =
    row !== null &&
    ((row.status === "pending" && row.nextAttemptAt <= now) ||
      (row.status === "delivering" && (row.leaseUntil ?? 0) < now));
  if (!row || !claimable) return { claimed: false };

  const payload = await buildLoanEventPayload(deps, row);
  if (!payload) {
    await deps.outbox.markFailed(row.id, { attempts: row.attempts, lastStatus: null, lastError: "Loan no longer exists" });
    return { claimed: false };
  }
  await deps.outbox.markDelivering(row.id, now + LEASE_MS);
  return { claimed: true, eventId: row.eventId, body: JSON.stringify(payload) };
}

export async function recordAttempt(
  deps: { outbox: OutboxRepo; automation: AutomationEventRepo; scheduler: DeliveryScheduler; clock: Clock },
  outboxId: string,
  result: AttemptResult,
): Promise<void> {
  const row = await deps.outbox.get(outboxId);
  // Someone else owns it now (our lease ran out and the sweep re-dispatched it).
  if (!row || row.status !== "delivering") return;

  const now = deps.clock.now();
  const attempts = row.attempts + 1;
  const lastStatus = result.kind === "response" ? result.status : null;
  const decision = decide(result, attempts, deps.clock.random());

  if (decision.action === "retry") {
    const nextAttemptAt = now + decision.delayMs;
    await deps.outbox.markRetry(row.id, { attempts, nextAttemptAt, lastStatus, lastError: decision.error });
    await deps.scheduler.deliverAt(row.id, nextAttemptAt);
    return;
  }

  const delivered = decision.action === "delivered";
  if (delivered) await deps.outbox.markDelivered(row.id, attempts, lastStatus ?? 200);
  else await deps.outbox.markFailed(row.id, { attempts, lastStatus, lastError: decision.error });

  // One activity entry per event, keyed by eventId; a later successful retry replaces a failure.
  const entry = {
    loanId: row.loanId,
    type: delivered ? ("notification_sent" as const) : ("notification_failed" as const),
    idempotencyKey: row.eventId,
    payloadHash: null,
    channel: "n8n",
    detail: delivered ? row.type : `${row.type}: ${decision.action === "fail" ? decision.error : ""}`,
    createdAt: now,
  };
  const existing = await deps.automation.findByKey(row.eventId);
  if (existing) await deps.automation.replace(existing.id, entry);
  else await deps.automation.insert(entry);
}

export const SWEEP_BATCH = 100;

/** Cron safety net: re-dispatch anything due or stuck (e.g. a scheduled run that never happened). */
export async function sweepOutbox(deps: { outbox: OutboxRepo; scheduler: DeliveryScheduler; clock: Clock }): Promise<number> {
  const due = await deps.outbox.listDue(deps.clock.now(), SWEEP_BATCH);
  for (const row of due) await deps.scheduler.deliverNow(row.id);
  return due.length;
}
