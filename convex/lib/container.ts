/**
 * Composition root: builds use-case dependencies from a Convex ctx.
 * Plain functions, no DI library. Tests build the same shapes with in-memory fakes.
 *
 * Queries get readers only (no writes, no clock). Mutations get writers, the
 * clock and the delivery scheduler.
 */
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { systemClock } from "../infrastructure/clock";
import { convexDeliveryScheduler } from "../infrastructure/events/deliveryScheduler";
import { outboxPublisher } from "../infrastructure/events/outboxPublisher";
import { convexAutomationEventReader, convexAutomationEventRepo } from "../infrastructure/repos/convexAutomationEventRepo";
import { convexLoanReader, convexLoanRepo } from "../infrastructure/repos/convexLoanRepo";
import { convexOutboxReader, convexOutboxRepo } from "../infrastructure/repos/convexOutboxRepo";
import { convexToolReader, convexToolRepo } from "../infrastructure/repos/convexToolRepo";
import { convexUserReader, convexUserRepo } from "../infrastructure/repos/convexUserRepo";
import { convexWebhookReceipts } from "../infrastructure/repos/convexWebhookReceipts";

export function makeReadDeps(ctx: Pick<QueryCtx, "db">) {
  return {
    users: convexUserReader(ctx.db),
    tools: convexToolReader(ctx.db),
    loans: convexLoanReader(ctx.db),
    outbox: convexOutboxReader(ctx.db),
    automation: convexAutomationEventReader(ctx.db),
  };
}

export function makeDeps(ctx: Pick<MutationCtx, "db" | "scheduler">) {
  const scheduler = convexDeliveryScheduler(ctx.scheduler);
  return {
    users: convexUserRepo(ctx.db),
    tools: convexToolRepo(ctx.db),
    loans: convexLoanRepo(ctx.db),
    outbox: convexOutboxRepo(ctx.db),
    automation: convexAutomationEventRepo(ctx.db),
    receipts: convexWebhookReceipts(ctx.db),
    scheduler,
    events: outboxPublisher(ctx.db, scheduler, systemClock.now),
    clock: systemClock,
  };
}
