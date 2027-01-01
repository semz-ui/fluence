import { authorize } from "../../domain/errors";
import type { ToolId } from "../../domain/ids";
import { canModerate, type Actor } from "../../domain/user";
import type { Clock, EventPublisher, LoanRepo, ToolRepo } from "../ports";
import { deleteTool } from "../tools/deleteTool";

/**
 * Moderation: an admin removes any listing. Same rules as an owner deleting
 * (soft delete, pending requests declined, blocked while lent out), so there's
 * one delete path to reason about. Use "mark returned" first if a tool is out.
 */
export async function removeToolAsAdmin(
  deps: { tools: ToolRepo; loans: LoanRepo; events: EventPublisher; clock: Clock },
  actor: Actor,
  toolId: ToolId,
): Promise<void> {
  authorize(canModerate(actor), "Only admins can remove other people's listings.");
  await deleteTool(deps, actor, toolId);
}
