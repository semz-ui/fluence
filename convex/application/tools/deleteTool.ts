import { authorize, conflict, notFound } from "../../domain/errors";
import type { ToolId } from "../../domain/ids";
import { canRemoveTool, type Actor } from "../../domain/user";
import type { Clock, EventPublisher, LoanRepo, ToolRepo } from "../ports";

/**
 * Owner deletes their listing, or an admin removes any listing (moderation).
 * Blocked while the tool is lent out or booked: an approved loan must be
 * returned first, so nobody loses track of a tool that's in someone's garage.
 *
 * Soft delete keeps loan history readable. Pending requests are declined in
 * the same transaction, so borrowers are told instead of waiting forever.
 */
export async function deleteTool(
  deps: { tools: ToolRepo; loans: LoanRepo; events: EventPublisher; clock: Clock },
  actor: Actor,
  toolId: ToolId,
): Promise<void> {
  const tool = (await deps.tools.get(toolId)) ?? notFound("tool");
  authorize(canRemoveTool(actor, tool), "You can only delete your own listings.");

  const approved = await deps.loans.listByToolAndStatus(tool.id, "approved");
  if (approved.length > 0) {
    conflict("This tool has an approved loan. Mark it returned before deleting the listing.");
  }

  const now = deps.clock.now();
  for (const request of await deps.loans.listByToolAndStatus(tool.id, "pending")) {
    await deps.loans.updateStatus(request.id, "declined", now);
    await deps.events.publish({ type: "loan.declined", loanId: request.id });
  }
  await deps.tools.softDelete(tool.id, now);
}
