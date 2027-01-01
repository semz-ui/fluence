import type { DeliveryScheduler, EventPublisher } from "../../application/ports";
import type { Id } from "../../_generated/dataModel";
import type { DatabaseWriter } from "../../_generated/server";

/** Payload schema version sent to n8n as `v`. Bump when the payload shape changes. */
export const LOAN_EVENT_SCHEMA_VERSION = 1;

/**
 * Transactional outbox (PLAN.md §3.3): the event row is written in the SAME
 * transaction as the state change, so an event exists if and only if the change
 * committed. Scheduling the delivery is part of that transaction too: Convex
 * only runs scheduled functions from mutations that commit. Nothing here
 * touches the network; mutations can't.
 */
export function outboxPublisher(db: DatabaseWriter, scheduler: DeliveryScheduler, now: () => number): EventPublisher {
  return {
    async publish(event) {
      const at = now();
      const id = await db.insert("outbox", {
        eventId: `evt_${crypto.randomUUID()}`,
        type: event.type,
        loanId: event.loanId as string as Id<"loans">,
        schemaVersion: LOAN_EVENT_SCHEMA_VERSION,
        status: "pending",
        attempts: 0,
        nextAttemptAt: at,
        createdAt: at,
      });
      await scheduler.deliverNow(id);
    },
  };
}
