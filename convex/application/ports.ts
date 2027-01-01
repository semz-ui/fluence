/**
 * Ports: the interfaces use cases depend on. Infrastructure implements them
 * with ctx.db / the scheduler; tests implement them in memory.
 *
 * Rules (PLAN.md §3.2):
 *  - Method names mirror an index (e.g. listByOwnerAndStatus ↔ by_owner_and_status).
 *    No generic find(predicate): that would hide a table scan.
 *  - Readers are separate from writers, so queries can only get read access.
 *  - One use case runs in one Convex transaction; ports never call ctx.run*.
 *
 */
import type { LoanId, ToolId, UserId } from "../domain/ids";
import type { IsoDate } from "../domain/isoDate";
import type { Loan, LoanStatus } from "../domain/loan";
import type { Category, Tool, ToolInput } from "../domain/tool";
import type { Role, User } from "../domain/user";

// ── Users ────────────────────────────────────────────────────────────────────
export interface UserReader {
  get(id: UserId): Promise<User | null>;
  findByTokenIdentifier(tokenIdentifier: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  /** Admin directory. Bounded; small community app (see README production notes). */
  listAll(): Promise<User[]>;
}

export interface NewUser {
  tokenIdentifier: string;
  name: string;
  email: string | null;
}

export interface UserRepo extends UserReader {
  /** New users always start as role "user", not trusted. */
  insert(user: NewUser): Promise<UserId>;
  updateProfile(id: UserId, profile: { name: string; email: string | null }): Promise<void>;
  setRole(id: UserId, role: Role): Promise<void>;
  setTrustedLender(id: UserId, trusted: boolean): Promise<void>;
}

// ── Tools ──────────────────────────────────────────────────────────
export interface ToolReader {
  /** Null for missing or deleted tools. */
  get(id: ToolId): Promise<Tool | null>;
  /** Includes deleted tools, so loan history can still show what was borrowed. */
  getForHistory(id: ToolId): Promise<Tool | null>;
  listByOwner(ownerId: UserId): Promise<Tool[]>;
  listListed(category?: Category): Promise<Tool[]>;
}

export interface ToolRepo extends ToolReader {
  insert(ownerId: UserId, input: ToolInput, at: number): Promise<ToolId>;
  update(id: ToolId, input: ToolInput): Promise<void>;
  /**
   * Soft delete: unlists the tool and hides it from every read, but keeps the
   * row so past loans still show what was borrowed.
   */
  softDelete(id: ToolId, at: number): Promise<void>;
}

// ── Loans ──────────────────────────────────────────────────────────
export interface LoanReader {
  get(id: LoanId): Promise<Loan | null>;
  listByToolAndStatus(toolId: ToolId, status: LoanStatus): Promise<Loan[]>;
  listByBorrowerAndStatus(borrowerId: UserId, status: LoanStatus): Promise<Loan[]>;
  listByOwnerAndStatus(ownerId: UserId, status: LoanStatus): Promise<Loan[]>;
  /** Approved loans whose end date is on or before `date` (for reminders). */
  listApprovedEndingBy(date: IsoDate): Promise<Loan[]>;
  /** Admin: every loan in one status, latest end date first, bounded. */
  listByStatus(status: LoanStatus): Promise<Loan[]>;
}

// ── Outbox (transactional outbox; delivered to n8n by an action) ──
export type OutboxStatus = "pending" | "delivering" | "delivered" | "failed";

export interface OutboxRow {
  id: string;
  eventId: string;
  type: DomainEventType;
  loanId: LoanId;
  schemaVersion: number;
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: number;
  leaseUntil: number | null;
  lastStatus: number | null;
  lastError: string | null;
  createdAt: number;
}

export type FailedDelivery = Pick<
  OutboxRow,
  "id" | "eventId" | "type" | "loanId" | "attempts" | "lastStatus" | "lastError" | "createdAt"
>;

export interface OutboxReader {
  get(id: string): Promise<OutboxRow | null>;
  listFailed(): Promise<FailedDelivery[]>;
  /** Pending rows whose next attempt is due, and delivering rows whose lease ran out. */
  listDue(now: number, limit: number): Promise<OutboxRow[]>;
}

export interface OutboxRepo extends OutboxReader {
  /** Puts a failed row back in the queue with a fresh attempt budget. */
  requeue(id: string, at: number): Promise<void>;
  markDelivering(id: string, leaseUntil: number): Promise<void>;
  markDelivered(id: string, attempts: number, lastStatus: number): Promise<void>;
  markRetry(id: string, update: { attempts: number; nextAttemptAt: number; lastStatus: number | null; lastError: string }): Promise<void>;
  markFailed(id: string, update: { attempts: number; lastStatus: number | null; lastError: string }): Promise<void>;
}

/** Hands an outbox row to the delivery action (ctx.scheduler in production). */
export interface DeliveryScheduler {
  deliverNow(outboxId: string): Promise<void>;
  deliverAt(outboxId: string, at: number): Promise<void>;
}

// ── Automation activity (shown to admins and on each loan) ──
export type AutomationEventType =
  | "notification_sent"
  | "notification_failed"
  | "reminder_sent"
  | "reminder_failed"
  | "automation_error";

export interface AutomationEvent {
  id: string;
  loanId: LoanId | null;
  type: AutomationEventType;
  /** Outbox eventId, reminderKey or webhook-id: at most one event per key. */
  idempotencyKey: string;
  payloadHash: string | null;
  channel: string | null;
  detail: string | null;
  createdAt: number;
}

export interface AutomationEventReader {
  findByKey(key: string): Promise<AutomationEvent | null>;
  listByLoan(loanId: LoanId): Promise<AutomationEvent[]>;
}

export interface AutomationEventRepo extends AutomationEventReader {
  insert(event: Omit<AutomationEvent, "id">): Promise<void>;
  replace(id: string, event: Omit<AutomationEvent, "id">): Promise<void>;
}

/** Inbound webhook-ids already processed (replay protection beyond the timestamp window). */
export interface WebhookReceipts {
  seen(webhookId: string): Promise<boolean>;
  record(webhookId: string, at: number): Promise<void>;
  /** Deletes receipts older than `before`; returns how many were removed. */
  prune(before: number, limit: number): Promise<number>;
}

export type NewLoan = Omit<Loan, "id" | "status">;

export interface LoanRepo extends LoanReader {
  /** Inserts a new request with status "pending". */
  insert(loan: NewLoan): Promise<LoanId>;
  /** Records the new status and when it happened (decidedAt / cancelledAt / returnedAt). */
  updateStatus(id: LoanId, status: LoanStatus, at: number): Promise<void>;
}

// ── Events and time ──────────────────────────────────────────────────────────
export type DomainEventType =
  | "loan.requested"
  | "loan.approved"
  | "loan.declined"
  | "loan.cancelled"
  | "loan.returned";

export interface DomainEvent {
  type: DomainEventType;
  loanId: LoanId;
}

/** Records an event for delivery. Writes an outbox row in the SAME transaction; never calls fetch. */
export interface EventPublisher {
  publish(event: DomainEvent): Promise<void>;
}

/** Only available in mutations and actions. Queries take `today` as an argument instead. */
export interface Clock {
  now(): number;
  today(): IsoDate;
  /** In [0, 1). Convex seeds Math.random per mutation, so it's safe in mutations. */
  random(): number;
}
