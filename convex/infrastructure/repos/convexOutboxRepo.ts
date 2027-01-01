import type { FailedDelivery, OutboxReader, OutboxRepo, OutboxRow } from "../../application/ports";
import type { LoanId } from "../../domain/ids";
import type { Doc, Id } from "../../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../../_generated/server";
import { MAX_LIST } from "./convexToolRepo";

function toRow(doc: Doc<"outbox">): OutboxRow {
  return {
    id: doc._id,
    eventId: doc.eventId,
    type: doc.type,
    loanId: doc.loanId as string as LoanId,
    schemaVersion: doc.schemaVersion,
    status: doc.status,
    attempts: doc.attempts,
    nextAttemptAt: doc.nextAttemptAt,
    leaseUntil: doc.leaseUntil ?? null,
    lastStatus: doc.lastStatus ?? null,
    lastError: doc.lastError ?? null,
    createdAt: doc.createdAt,
  };
}

const toFailed = ({ id, eventId, type, loanId, attempts, lastStatus, lastError, createdAt }: OutboxRow): FailedDelivery => ({
  id,
  eventId,
  type,
  loanId,
  attempts,
  lastStatus,
  lastError,
  createdAt,
});

const docId = (id: string) => id as Id<"outbox">;

export function convexOutboxReader(db: DatabaseReader): OutboxReader {
  return {
    async get(id) {
      const normalized = db.normalizeId("outbox", id);
      const doc = normalized && (await db.get("outbox", normalized));
      return doc ? toRow(doc) : null;
    },
    async listFailed() {
      const docs = await db
        .query("outbox")
        .withIndex("by_status_and_nextAttemptAt", (q) => q.eq("status", "failed"))
        .order("desc")
        .take(MAX_LIST);
      return docs.map(toRow).map(toFailed);
    },
    async listDue(now, limit) {
      const pending = await db
        .query("outbox")
        .withIndex("by_status_and_nextAttemptAt", (q) => q.eq("status", "pending").lte("nextAttemptAt", now))
        .take(limit);
      // Few rows are ever "delivering" at once (one per in-flight attempt), so filtering them here is cheap.
      const delivering = await db
        .query("outbox")
        .withIndex("by_status_and_nextAttemptAt", (q) => q.eq("status", "delivering"))
        .take(limit);
      return [...pending, ...delivering.filter((d) => (d.leaseUntil ?? 0) < now)].slice(0, limit).map(toRow);
    },
  };
}

export function convexOutboxRepo(db: DatabaseWriter): OutboxRepo {
  return {
    ...convexOutboxReader(db),
    async requeue(id, at) {
      await db.patch("outbox", docId(id), {
        status: "pending",
        attempts: 0,
        nextAttemptAt: at,
        leaseUntil: undefined,
        lastError: undefined,
        lastStatus: undefined,
      });
    },
    async markDelivering(id, leaseUntil) {
      await db.patch("outbox", docId(id), { status: "delivering", leaseUntil });
    },
    async markDelivered(id, attempts, lastStatus) {
      await db.patch("outbox", docId(id), { status: "delivered", attempts, lastStatus, leaseUntil: undefined, lastError: undefined });
    },
    async markRetry(id, u) {
      await db.patch("outbox", docId(id), {
        status: "pending",
        attempts: u.attempts,
        nextAttemptAt: u.nextAttemptAt,
        lastStatus: u.lastStatus ?? undefined,
        lastError: u.lastError,
        leaseUntil: undefined,
      });
    },
    async markFailed(id, u) {
      await db.patch("outbox", docId(id), {
        status: "failed",
        attempts: u.attempts,
        lastStatus: u.lastStatus ?? undefined,
        lastError: u.lastError,
        leaseUntil: undefined,
      });
    },
  };
}
