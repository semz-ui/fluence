import { DomainError } from "./errors";
import type { LoanId, ToolId, UserId } from "./ids";
import { addDays, daysBetween, type IsoDate } from "./isoDate";

export const LOAN_STATUSES = ["pending", "approved", "declined", "cancelled", "returned"] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

/** What the UI shows: the stored status, plus the derived "overdue". */
export type LoanDisplayStatus = LoanStatus | "overdue";

export interface Loan {
  readonly id: LoanId;
  readonly toolId: ToolId;
  readonly ownerId: UserId;
  readonly borrowerId: UserId;
  readonly startDate: IsoDate;
  readonly endDate: IsoDate;
  readonly status: LoanStatus;
  /** Optional note from the borrower to the lender. */
  readonly message?: string;
  readonly createdAt: number;
  /** When the owner approved or declined. */
  readonly decidedAt?: number;
  readonly returnedAt?: number;
  readonly cancelledAt?: number;
}

export const LOAN_MESSAGE_MAX = 300;

/** Statuses where the loan still matters day to day (shown above history). */
export const ACTIVE_STATUSES: readonly LoanStatus[] = ["pending", "approved"];

/**
 * Privacy by design (PLAN.md §2.3): the two people see each other's contact
 * details only while a loan is approved, i.e. when they need to arrange
 * handover and return. Before that, and after it ends, only names are shared.
 */
export function contactVisible(status: LoanStatus): boolean {
  return status === "approved";
}

/**
 * The only legal status changes. Everything else is rejected, so invalid
 * states can't be reached (PLAN.md §2.4).
 *
 *   pending ──► approved ──► returned
 *      ├──► declined
 *      └──► cancelled
 */
const TRANSITIONS: Readonly<Record<LoanStatus, readonly LoanStatus[]>> = {
  pending: ["approved", "declined", "cancelled"],
  approved: ["returned"],
  declined: [],
  cancelled: [],
  returned: [],
};

export function canTransition(from: LoanStatus, to: LoanStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: LoanStatus, to: LoanStatus): void {
  if (!canTransition(from, to)) {
    throw new DomainError("INVALID_TRANSITION", `A ${from} request can't be marked ${to}.`);
  }
}

/** Overdue is derived, never stored: approved, and the end date has passed. */
export function isOverdue(loan: Pick<Loan, "status" | "endDate">, today: IsoDate): boolean {
  return loan.status === "approved" && loan.endDate < today;
}

export function daysOverdue(loan: Pick<Loan, "status" | "endDate">, today: IsoDate): number {
  return isOverdue(loan, today) ? daysBetween(loan.endDate, today) : 0;
}

export function displayStatus(loan: Pick<Loan, "status" | "endDate">, today: IsoDate): LoanDisplayStatus {
  return isOverdue(loan, today) ? "overdue" : loan.status;
}

// ── Reminder cadence ─────────────────────────────────────────────────────────
// A few gentle reminders, then hand over to people instead of nagging
// (research report, "The reminder workflow should stop nagging after three messages").

export type ReminderKind = "due_tomorrow" | "due_today" | "overdue";

/** Days after the end date on which the single overdue reminder goes out. */
export const OVERDUE_REMINDER_DAY = 3;
/** From this many days overdue, the loan is flagged to the lender and admin instead. */
export const ESCALATE_AFTER_DAYS = OVERDUE_REMINDER_DAY + 1;

/** Which reminder (if any) the borrower should get on `today`. */
export function reminderKindFor(loan: Pick<Loan, "status" | "endDate">, today: IsoDate): ReminderKind | null {
  if (loan.status !== "approved") return null;
  if (addDays(today, 1) === loan.endDate) return "due_tomorrow";
  if (today === loan.endDate) return "due_today";
  if (addDays(loan.endDate, OVERDUE_REMINDER_DAY) === today) return "overdue";
  return null;
}

/**
 * The single day the lender is asked to follow up personally: the day after
 * the borrower's last reminder. Once, not daily, so nobody is nagged.
 */
export function escalationDueOn(loan: Pick<Loan, "status" | "endDate">, today: IsoDate): boolean {
  return daysOverdue(loan, today) === ESCALATE_AFTER_DAYS;
}

/** Overdue long enough that the lender and admin should follow up personally. */
export function needsEscalation(loan: Pick<Loan, "status" | "endDate">, today: IsoDate): boolean {
  return daysOverdue(loan, today) >= ESCALATE_AFTER_DAYS;
}

/**
 * Semantic idempotency key for a reminder: at most one per loan per day.
 * The day is the fixed-UTC calendar day used everywhere in LendLoop.
 */
export function reminderKey(loanId: LoanId, today: IsoDate): string {
  return `${loanId}:${today}`;
}
