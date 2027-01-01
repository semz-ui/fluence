import type { AutomationEvent, AutomationEventReader, AutomationEventRepo } from "../../application/ports";
import type { LoanId } from "../../domain/ids";
import type { Doc, Id } from "../../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../../_generated/server";

const PER_LOAN_LIMIT = 50;

function toEvent(doc: Doc<"automationEvents">): AutomationEvent {
  return {
    id: doc._id,
    loanId: (doc.loanId as string | undefined as LoanId | undefined) ?? null,
    type: doc.type,
    idempotencyKey: doc.idempotencyKey,
    payloadHash: doc.payloadHash ?? null,
    channel: doc.channel ?? null,
    detail: doc.detail ?? null,
    createdAt: doc.createdAt,
  };
}

function toDoc(e: Omit<AutomationEvent, "id">) {
  return {
    loanId: e.loanId ? (e.loanId as string as Id<"loans">) : undefined,
    type: e.type,
    idempotencyKey: e.idempotencyKey,
    payloadHash: e.payloadHash ?? undefined,
    channel: e.channel ?? undefined,
    detail: e.detail ?? undefined,
    createdAt: e.createdAt,
  };
}

export function convexAutomationEventReader(db: DatabaseReader): AutomationEventReader {
  return {
    async findByKey(key) {
      const doc = await db
        .query("automationEvents")
        .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", key))
        .unique();
      return doc && toEvent(doc);
    },
    async listByLoan(loanId) {
      const docs = await db
        .query("automationEvents")
        .withIndex("by_loan", (q) => q.eq("loanId", loanId as string as Id<"loans">))
        .order("desc")
        .take(PER_LOAN_LIMIT);
      return docs.map(toEvent);
    },
  };
}

export function convexAutomationEventRepo(db: DatabaseWriter): AutomationEventRepo {
  return {
    ...convexAutomationEventReader(db),
    async insert(event) {
      await db.insert("automationEvents", toDoc(event));
    },
    async replace(id, event) {
      await db.replace("automationEvents", id as Id<"automationEvents">, toDoc(event));
    },
  };
}
