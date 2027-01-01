/**
 * A loan's activity timeline: what people did (requested, approved, …) merged
 * with what the automation did (emails, reminders), oldest first.
 *
 * Data minimization: entries carry a type, a time and who it was for. They
 * never carry email addresses or error text. Admins see automation errors
 * (without the text, which is on the admin screen); the two people don't.
 */
import { authorize, notFound } from "../../domain/errors";
import type { LoanId } from "../../domain/ids";
import { addDays, type IsoDate } from "../../domain/isoDate";
import { ESCALATE_AFTER_DAYS, OVERDUE_REMINDER_DAY, type Loan } from "../../domain/loan";
import { canViewLoan, isAdmin, type Actor } from "../../domain/user";
import { RECIPIENT } from "../delivery/loanEventPayload";
import { parseReminderKey } from "../automation/writeBacks";
import type { AutomationEvent, AutomationEventReader, DomainEventType, LoanReader } from "../ports";

export type Party = "owner" | "borrower";
export type ReminderType = "due_tomorrow" | "due_today" | "overdue" | "escalation" | "other";

export type ActivityEntry =
  | { kind: "requested" | "approved" | "declined" | "cancelled" | "returned"; at: number }
  /** The automation emailed `to` about the loan change `about`. */
  | { kind: "notified"; at: number; to: Party; about: DomainEventType }
  /** The email couldn't be handed to n8n yet (it retries; admins see the details). */
  | { kind: "notify_delayed"; at: number; to: Party; about: DomainEventType }
  | { kind: "reminder_sent" | "reminder_failed"; at: number; to: Party; reminder: ReminderType }
  /** Admins only. */
  | { kind: "automation_error"; at: number };

type Deps = { loans: LoanReader; automation: AutomationEventReader };

const EVENT_TYPES = new Set<string>(Object.keys(RECIPIENT));

/** Which reminder a reminderKey was, from its day relative to the loan's end date. */
export function reminderTypeFor(loan: Pick<Loan, "endDate">, day: IsoDate): ReminderType {
  if (day === addDays(loan.endDate, -1)) return "due_tomorrow";
  if (day === loan.endDate) return "due_today";
  if (day === addDays(loan.endDate, OVERDUE_REMINDER_DAY)) return "overdue";
  if (day === addDays(loan.endDate, ESCALATE_AFTER_DAYS)) return "escalation";
  return "other";
}

function fromAutomation(loan: Loan, e: AutomationEvent, admin: boolean): ActivityEntry | null {
  switch (e.type) {
    case "notification_sent":
    case "notification_failed": {
      // detail starts with the event type ("loan.requested" or "loan.requested: <error>").
      const about = e.detail?.split(":")[0] ?? "";
      if (!EVENT_TYPES.has(about)) return null;
      const type = about as DomainEventType;
      const kind = e.type === "notification_sent" ? "notified" : "notify_delayed";
      return { kind, at: e.createdAt, to: RECIPIENT[type], about: type };
    }
    case "reminder_sent":
    case "reminder_failed": {
      const parsed = parseReminderKey(e.idempotencyKey);
      const reminder = parsed ? reminderTypeFor(loan, parsed.day as IsoDate) : "other";
      return { kind: e.type, at: e.createdAt, to: reminder === "escalation" ? "owner" : "borrower", reminder };
    }
    case "automation_error":
      return admin ? { kind: "automation_error", at: e.createdAt } : null;
  }
}

export async function getLoanActivity(deps: Deps, actor: Actor, loanId: LoanId): Promise<ActivityEntry[]> {
  const loan = (await deps.loans.get(loanId)) ?? notFound("loan");
  authorize(canViewLoan(actor, loan), "You can only see activity for your own loans.");

  const entries: ActivityEntry[] = [{ kind: "requested", at: loan.createdAt }];
  if (loan.decidedAt !== undefined && (loan.status === "approved" || loan.status === "returned")) {
    entries.push({ kind: "approved", at: loan.decidedAt });
  }
  if (loan.decidedAt !== undefined && loan.status === "declined") entries.push({ kind: "declined", at: loan.decidedAt });
  if (loan.cancelledAt !== undefined) entries.push({ kind: "cancelled", at: loan.cancelledAt });
  if (loan.returnedAt !== undefined) entries.push({ kind: "returned", at: loan.returnedAt });

  const admin = isAdmin(actor);
  for (const e of await deps.automation.listByLoan(loan.id)) {
    const entry = fromAutomation(loan, e, admin);
    if (entry) entries.push(entry);
  }
  // Stable: a person's action sorts before the email it caused when both share a millisecond.
  return entries.map((e, i) => ({ e, i })).sort((a, b) => a.e.at - b.e.at || a.i - b.i).map(({ e }) => e);
}
