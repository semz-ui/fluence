import { createDateRange, overlaps, type DateRange } from "../../domain/dateRange";
import { authorize, conflict, invalid, notFound } from "../../domain/errors";
import type { LoanId, ToolId } from "../../domain/ids";
import { LOAN_MESSAGE_MAX, type Loan } from "../../domain/loan";
import { canRequestLoan, type Actor } from "../../domain/user";
import type { Clock, EventPublisher, LoanRepo, ToolReader } from "../ports";

export const rangeOf = (loan: Pick<Loan, "startDate" | "endDate">): DateRange => ({
  start: loan.startDate,
  end: loan.endDate,
});

export interface RequestLoanInput {
  toolId: ToolId;
  startDate: string;
  endDate: string;
  message?: string;
}

/**
 * A neighbor asks to borrow a tool for a date range.
 * Rules: signed in (builder), not your own tool, listed, valid range, no overlap
 * with an approved loan, and no duplicate overlapping request from the same person.
 */
export async function requestLoan(
  deps: { tools: ToolReader; loans: LoanRepo; events: EventPublisher; clock: Clock },
  actor: Actor,
  input: RequestLoanInput,
): Promise<LoanId> {
  const tool = (await deps.tools.get(input.toolId)) ?? notFound("tool");
  authorize(
    canRequestLoan(actor, tool),
    tool.ownerId === actor.id ? "You can't borrow your own tool." : "This tool isn't available to borrow.",
  );

  const range = createDateRange(input.startDate, input.endDate, deps.clock.today());
  const message = input.message?.trim() || undefined;
  if (message && message.length > LOAN_MESSAGE_MAX) {
    invalid(`Keep the message to ${LOAN_MESSAGE_MAX} characters or fewer.`, "message");
  }

  const approved = await deps.loans.listByToolAndStatus(tool.id, "approved");
  if (approved.some((l) => overlaps(range, rangeOf(l)))) {
    conflict("Those dates overlap with an existing loan. Pick other dates.");
  }
  const pending = await deps.loans.listByToolAndStatus(tool.id, "pending");
  if (pending.some((l) => l.borrowerId === actor.id && overlaps(range, rangeOf(l)))) {
    conflict("You've already asked for this tool on overlapping dates.");
  }

  const loanId = await deps.loans.insert({
    toolId: tool.id,
    ownerId: tool.ownerId,
    borrowerId: actor.id,
    startDate: range.start,
    endDate: range.end,
    message,
    createdAt: deps.clock.now(),
  });
  await deps.events.publish({ type: "loan.requested", loanId });
  return loanId;
}
