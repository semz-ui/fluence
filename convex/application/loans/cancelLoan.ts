import { authorize, notFound } from "../../domain/errors";
import type { LoanId } from "../../domain/ids";
import { assertTransition } from "../../domain/loan";
import { canCancel, type Actor } from "../../domain/user";
import type { Clock, EventPublisher, LoanRepo } from "../ports";

/** The borrower withdraws a request that hasn't been answered yet. */
export async function cancelLoan(
  deps: { loans: LoanRepo; events: EventPublisher; clock: Clock },
  actor: Actor,
  loanId: LoanId,
): Promise<void> {
  const loan = (await deps.loans.get(loanId)) ?? notFound("request");
  authorize(canCancel(actor, loan), "Only the person who asked can cancel this request.");
  assertTransition(loan.status, "cancelled");
  await deps.loans.updateStatus(loan.id, "cancelled", deps.clock.now());
  await deps.events.publish({ type: "loan.cancelled", loanId: loan.id });
}
