import type {
  AutomationEvent,
  AutomationEventRepo,
  DeliveryScheduler,
  OutboxRepo,
  OutboxRow,
  WebhookReceipts,
} from "../../convex/application/ports";
import type { LoanId } from "../../convex/domain/ids";

export class InMemoryOutbox implements OutboxRepo {
  readonly rows = new Map<string, OutboxRow>();

  seed(row: Partial<OutboxRow> & Pick<OutboxRow, "id" | "loanId">): OutboxRow {
    const full: OutboxRow = {
      eventId: `evt_${row.id}`,
      type: "loan.requested",
      schemaVersion: 1,
      status: "pending",
      attempts: 0,
      nextAttemptAt: 0,
      leaseUntil: null,
      lastStatus: null,
      lastError: null,
      createdAt: 0,
      ...row,
    };
    this.rows.set(full.id, full);
    return full;
  }
  private patch(id: string, p: Partial<OutboxRow>) {
    this.rows.set(id, { ...this.rows.get(id)!, ...p });
  }
  async get(id: string) {
    return this.rows.get(id) ?? null;
  }
  async listFailed() {
    return [...this.rows.values()].filter((r) => r.status === "failed");
  }
  async listDue(now: number, limit: number) {
    return [...this.rows.values()]
      .filter((r) => (r.status === "pending" && r.nextAttemptAt <= now) || (r.status === "delivering" && (r.leaseUntil ?? 0) < now))
      .slice(0, limit);
  }
  async requeue(id: string, at: number) {
    this.patch(id, { status: "pending", attempts: 0, nextAttemptAt: at, leaseUntil: null, lastError: null, lastStatus: null });
  }
  async markDelivering(id: string, leaseUntil: number) {
    this.patch(id, { status: "delivering", leaseUntil });
  }
  async markDelivered(id: string, attempts: number, lastStatus: number) {
    this.patch(id, { status: "delivered", attempts, lastStatus, leaseUntil: null, lastError: null });
  }
  async markRetry(id: string, u: { attempts: number; nextAttemptAt: number; lastStatus: number | null; lastError: string }) {
    this.patch(id, { status: "pending", leaseUntil: null, ...u });
  }
  async markFailed(id: string, u: { attempts: number; lastStatus: number | null; lastError: string }) {
    this.patch(id, { status: "failed", leaseUntil: null, ...u });
  }
}

export class RecordingScheduler implements DeliveryScheduler {
  readonly calls: Array<{ id: string; at: number | "now" }> = [];
  async deliverNow(id: string) {
    this.calls.push({ id, at: "now" });
  }
  async deliverAt(id: string, at: number) {
    this.calls.push({ id, at });
  }
}

export class InMemoryAutomation implements AutomationEventRepo {
  readonly rows: AutomationEvent[] = [];
  async findByKey(key: string) {
    return this.rows.find((r) => r.idempotencyKey === key) ?? null;
  }
  async listByLoan(loanId: LoanId) {
    return this.rows.filter((r) => r.loanId === loanId);
  }
  async insert(e: Omit<AutomationEvent, "id">) {
    this.rows.push({ ...e, id: `ae_${this.rows.length + 1}` });
  }
  async replace(id: string, e: Omit<AutomationEvent, "id">) {
    const i = this.rows.findIndex((r) => r.id === id);
    this.rows[i] = { ...e, id };
  }
}

export class InMemoryReceipts implements WebhookReceipts {
  readonly rows = new Map<string, number>();
  async seen(id: string) {
    return this.rows.has(id);
  }
  async record(id: string, at: number) {
    this.rows.set(id, at);
  }
  async prune(before: number, limit: number) {
    let n = 0;
    for (const [id, at] of this.rows) {
      if (at < before && n < limit) {
        this.rows.delete(id);
        n++;
      }
    }
    return n;
  }
}
