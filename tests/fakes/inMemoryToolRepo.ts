import type { DomainEvent, EventPublisher, LoanRepo, NewLoan, ToolRepo } from "../../convex/application/ports";
import type { LoanId, ToolId, UserId } from "../../convex/domain/ids";
import type { IsoDate } from "../../convex/domain/isoDate";
import type { Loan, LoanStatus } from "../../convex/domain/loan";
import type { Category, Tool, ToolInput } from "../../convex/domain/tool";

type Row = Tool & { deletedAt?: number };

/** In-memory ToolRepo mirroring the Convex repo, including soft delete. */
export class InMemoryToolRepo implements ToolRepo {
  readonly rows = new Map<ToolId, Row>();
  private nextId = 1;

  async get(id: ToolId) {
    const row = this.rows.get(id);
    return row && row.deletedAt === undefined ? row : null;
  }
  async getForHistory(id: ToolId) {
    return this.rows.get(id) ?? null;
  }
  async listByOwner(ownerId: UserId) {
    return [...this.rows.values()].filter((t) => t.ownerId === ownerId && t.deletedAt === undefined);
  }
  async listListed(category?: Category) {
    return [...this.rows.values()].filter((t) => t.isListed && (category === undefined || t.category === category));
  }
  async insert(ownerId: UserId, input: ToolInput) {
    const id = `tool_${this.nextId++}` as ToolId;
    this.rows.set(id, { ...input, id, ownerId, isListed: true });
    return id;
  }
  async update(id: ToolId, input: ToolInput) {
    this.rows.set(id, { ...this.rows.get(id)!, ...input });
  }
  async softDelete(id: ToolId, at: number) {
    this.rows.set(id, { ...this.rows.get(id)!, isListed: false, deletedAt: at });
  }
}

/** In-memory LoanRepo. Tests can also seed loans in any status with `add`. */
export class InMemoryLoanRepo implements LoanRepo {
  rows: Loan[] = [];
  readonly changes: Array<{ id: LoanId; status: LoanStatus; at: number }> = [];

  add(loan: Omit<Loan, "id" | "createdAt"> & { createdAt?: number }): Loan {
    const full = { createdAt: 0, ...loan, id: `loan_${this.rows.length + 1}` as LoanId };
    this.rows.push(full);
    return full;
  }
  async insert(loan: NewLoan) {
    return this.add({ ...loan, status: "pending" }).id;
  }
  async updateStatus(id: LoanId, status: LoanStatus, at: number) {
    const field = { approved: "decidedAt", declined: "decidedAt", cancelled: "cancelledAt", returned: "returnedAt" }[
      status as Exclude<LoanStatus, "pending">
    ];
    this.rows = this.rows.map((l) => (l.id === id ? { ...l, status, ...(field ? { [field]: at } : {}) } : l));
    this.changes.push({ id, status, at });
  }
  status(id: LoanId) {
    return this.rows.find((l) => l.id === id)?.status;
  }
  async get(id: LoanId) {
    return this.rows.find((l) => l.id === id) ?? null;
  }
  async listByToolAndStatus(toolId: ToolId, status: LoanStatus) {
    return this.rows.filter((l) => l.toolId === toolId && l.status === status);
  }
  async listByBorrowerAndStatus(borrowerId: UserId, status: LoanStatus) {
    return this.rows.filter((l) => l.borrowerId === borrowerId && l.status === status);
  }
  async listByOwnerAndStatus(ownerId: UserId, status: LoanStatus) {
    return this.rows.filter((l) => l.ownerId === ownerId && l.status === status);
  }
  async listByStatus(status: LoanStatus) {
    return this.rows.filter((l) => l.status === status).sort((a, b) => b.endDate.localeCompare(a.endDate));
  }
  async listApprovedEndingBy(date: IsoDate) {
    return this.rows.filter((l) => l.status === "approved" && l.endDate <= date);
  }
}

/** Records published events so tests can assert on them. */
export class RecordingPublisher implements EventPublisher {
  readonly events: DomainEvent[] = [];
  async publish(event: DomainEvent) {
    this.events.push(event);
  }
  types() {
    return this.events.map((e) => e.type);
  }
}
