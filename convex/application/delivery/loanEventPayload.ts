import type { LoanId } from "../../domain/ids";
import type { LoanStatus } from "../../domain/loan";
import type { DomainEventType, LoanReader, ToolReader, UserReader } from "../ports";

/**
 * What n8n receives (PLAN.md §7.1). Versioned and minimal: only what the
 * message needs. One recipient, their own email, never anyone else's.
 */
export interface LoanEventPayloadV1 {
  v: 1;
  id: string;
  type: DomainEventType;
  occurredAt: string;
  loanId: LoanId;
  status: LoanStatus;
  toolName: string;
  startDate: string;
  endDate: string;
  recipientName: string;
  recipientEmail: string | null;
  /** First name-level label of the other person, for the message text. */
  otherPartyName: string;
}

/** Who should hear about each event: the person who didn't cause it. */
export const RECIPIENT: Record<DomainEventType, "owner" | "borrower"> = {
  "loan.requested": "owner",
  "loan.cancelled": "owner",
  "loan.approved": "borrower",
  "loan.declined": "borrower",
  "loan.returned": "borrower",
};

export async function buildLoanEventPayload(
  deps: { loans: LoanReader; tools: ToolReader; users: UserReader },
  event: { eventId: string; type: DomainEventType; loanId: LoanId; createdAt: number },
): Promise<LoanEventPayloadV1 | null> {
  const loan = await deps.loans.get(event.loanId);
  if (!loan) return null;
  const tool = await deps.tools.getForHistory(loan.toolId);
  const owner = await deps.users.get(loan.ownerId);
  const borrower = await deps.users.get(loan.borrowerId);
  const [recipient, other] = RECIPIENT[event.type] === "owner" ? [owner, borrower] : [borrower, owner];

  return {
    v: 1,
    id: event.eventId,
    type: event.type,
    occurredAt: new Date(event.createdAt).toISOString(),
    loanId: loan.id,
    status: loan.status,
    toolName: tool?.name ?? "Removed tool",
    startDate: loan.startDate,
    endDate: loan.endDate,
    recipientName: recipient?.name ?? "Neighbor",
    recipientEmail: recipient?.email ?? null,
    otherPartyName: other?.name ?? "A neighbor",
  };
}
