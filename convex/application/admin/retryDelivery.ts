import { authorize, conflict, notFound } from "../../domain/errors";
import { canModerate, type Actor } from "../../domain/user";
import type { Clock, DeliveryScheduler, OutboxRepo } from "../ports";

/**
 * Admin re-queues a dead-lettered delivery (e.g. after fixing n8n) and sends it
 * now. The same eventId is kept, so n8n's dedupe on webhook-id still holds if
 * the first attempt actually landed.
 */
export async function retryDelivery(
  deps: { outbox: OutboxRepo; scheduler: DeliveryScheduler; clock: Clock },
  actor: Actor,
  id: string,
): Promise<void> {
  authorize(canModerate(actor));
  const row = (await deps.outbox.get(id)) ?? notFound("delivery");
  if (row.status !== "failed") conflict("Only failed deliveries can be retried.");
  await deps.outbox.requeue(row.id, deps.clock.now());
  await deps.scheduler.deliverNow(row.id);
}
