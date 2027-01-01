import { authorize, notFound } from "../../domain/errors";
import type { LoanId } from "../../domain/ids";
import { assertTransition } from "../../domain/loan";
import { canMarkReturned, type Actor } from "../../domain/user";
import type { Clock, EventPublisher, LoanRepo, ToolReader } from "../ports";

/**
 * The lender confirms the tool is back (or an admin resolves a dispute).
 * Only the lender can confirm, because they're the one who knows it's back.
 */
export async function markReturned(
  deps: { tools: ToolReader; loans: LoanRepo; events: EventPublisher; clock: Clock },
  actor: Actor,
  loanId: LoanId,
): Promise<void> {
  const loan = (await deps.loans.get(loanId)) ?? notFound("loan");
  const tool = (await deps.tools.getForHistory(loan.toolId)) ?? notFound("tool");
  authorize(canMarkReturned(actor, tool), "Only the tool's owner can mark it returned.");
  assertTransition(loan.status, "returned");
  await deps.loans.updateStatus(loan.id, "returned", deps.clock.now());
  await deps.events.publish({ type: "loan.returned", loanId: loan.id });
}
