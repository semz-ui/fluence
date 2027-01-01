import type { WebhookReceipts } from "../../application/ports";
import type { DatabaseWriter } from "../../_generated/server";

export function convexWebhookReceipts(db: DatabaseWriter): WebhookReceipts {
  return {
    async seen(webhookId) {
      const doc = await db
        .query("processedWebhookEvents")
        .withIndex("by_webhookId", (q) => q.eq("webhookId", webhookId))
        .first();
      return doc !== null;
    },
    async record(webhookId, at) {
      await db.insert("processedWebhookEvents", { webhookId, receivedAt: at });
    },
    async prune(before, limit) {
      const old = await db
        .query("processedWebhookEvents")
        .withIndex("by_receivedAt", (q) => q.lt("receivedAt", before))
        .take(limit);
      for (const doc of old) await db.delete("processedWebhookEvents", doc._id);
      return old.length;
    },
  };
}
