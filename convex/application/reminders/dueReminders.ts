import type { LoanId } from "../../domain/ids";
import { addDays, type IsoDate } from "../../domain/isoDate";
import { daysOverdue, escalationDueOn, reminderKey, reminderKindFor, type ReminderKind } from "../../domain/loan";
import type { AutomationEventReader, LoanReader, ToolReader, UserReader } from "../ports";

export type DueReminderKind = ReminderKind | "escalation";

/**
 * One reminder n8n should send today. Convex owns the cadence (a domain rule);
 * n8n only delivers. Borrower reminders go to the borrower; the escalation goes
 * to the lender, once, instead of a fourth reminder to the borrower.
 */
export interface DueReminder {
  loanId: LoanId;
  reminderKey: string;
  kind: DueReminderKind;
  recipientName: string;
  recipientEmail: string | null;
  toolName: string;
  endDate: string;
  daysOverdue: number;
}

export async function listDueReminders(
  deps: { loans: LoanReader; tools: ToolReader; users: UserReader; automation: AutomationEventReader },
  today: IsoDate,
): Promise<DueReminder[]> {
  const candidates = await deps.loans.listApprovedEndingBy(addDays(today, 1));
  const out: DueReminder[] = [];

  for (const loan of candidates) {
    const kind: DueReminderKind | null = escalationDueOn(loan, today) ? "escalation" : reminderKindFor(loan, today);
    if (!kind) continue;

    const key = reminderKey(loan.id, today);
    // Already sent today (n8n re-ran the workflow): don't send it twice.
    if ((await deps.automation.findByKey(key))?.type === "reminder_sent") continue;

    const recipient = await deps.users.get(kind === "escalation" ? loan.ownerId : loan.borrowerId);
    const tool = await deps.tools.getForHistory(loan.toolId);
    out.push({
      loanId: loan.id,
      reminderKey: key,
      kind,
      recipientName: recipient?.name ?? "Neighbor",
      recipientEmail: recipient?.email ?? null,
      toolName: tool?.name ?? "Removed tool",
      endDate: loan.endDate,
      daysOverdue: daysOverdue(loan, today),
    });
  }
  return out.sort((a, b) => a.reminderKey.localeCompare(b.reminderKey));
}
