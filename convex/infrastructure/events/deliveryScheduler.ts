import type { DeliveryScheduler } from "../../application/ports";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import type { Scheduler } from "convex/server";

/** Adapter: DeliveryScheduler → ctx.scheduler + the internal deliver action. */
export function convexDeliveryScheduler(scheduler: Scheduler): DeliveryScheduler {
  return {
    async deliverNow(outboxId) {
      await scheduler.runAfter(0, internal.presentation.outbox.deliver, { outboxId: outboxId as Id<"outbox"> });
    },
    async deliverAt(outboxId, at) {
      await scheduler.runAt(at, internal.presentation.outbox.deliver, { outboxId: outboxId as Id<"outbox"> });
    },
  };
}
