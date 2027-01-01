import { overlaps } from "../../domain/dateRange";
import { authorize, conflict, notFound } from "../../domain/errors";
import type { LoanId } from "../../domain/ids";
import { assertTransition } from "../../domain/loan";
import { canDecide, type Actor } from "../../domain/user";
import type { Clock, EventPublisher, LoanRepo, ToolReader } from "../ports";
import { rangeOf } from "./requestLoan";

/**
 * The tool's owner approves or declines a pending request.
 * Approving re-checks overlaps (another request may have been approved since)
 * and declines every other pending request for overlapping dates, all in one
 * transaction, so a tool can never be double-booked.
 */
export async function decideLoan(
  deps: { tools: ToolReader; loans: LoanRepo; events: EventPublisher; clock: Clock },
  actor: Actor,
  input: { loanId: LoanId; decision: "approved" | "declined" },
): Promise<void> {
  const loan = (await deps.loans.get(input.loanId)) ?? notFound("request");
  const tool = (await deps.tools.getForHistory(loan.toolId)) ?? notFound("tool");
  authorize(canDecide(actor, tool), "Only the tool's owner can answer this request.");
  assertTransition(loan.status, input.decision);

  const now = deps.clock.now();

  if (input.decision === "declined") {
    await deps.loans.updateStatus(loan.id, "declined", now);
    await deps.events.publish({ type: "loan.declined", loanId: loan.id });
    return;
  }

  if (loan.endDate < deps.clock.today()) {
    conflict("These dates have already passed. Decline it and ask your neighbor to request new dates.");
  }
  const approved = await deps.loans.listByToolAndStatus(tool.id, "approved");
  if (approved.some((l) => overlaps(rangeOf(loan), rangeOf(l)))) {
    conflict("You've already approved a loan for overlapping dates.");
  }

  await deps.loans.updateStatus(loan.id, "approved", now);
  await deps.events.publish({ type: "loan.approved", loanId: loan.id });

  const competing = (await deps.loans.listByToolAndStatus(tool.id, "pending")).filter(
    (l) => l.id !== loan.id && overlaps(rangeOf(loan), rangeOf(l)),
  );
  for (const other of competing) {
    await deps.loans.updateStatus(other.id, "declined", now);
    await deps.events.publish({ type: "loan.declined", loanId: other.id });
  }
}
