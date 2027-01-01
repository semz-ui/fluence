import { authorize, notFound } from "../../domain/errors";
import type { ToolId } from "../../domain/ids";
import { normalizeToolInput, type ToolInput } from "../../domain/tool";
import { canEditTool, type Actor } from "../../domain/user";
import type { ToolRepo } from "../ports";

/** Only the owner edits a listing's details (admins can remove, not edit). */
export async function updateTool(
  deps: { tools: ToolRepo },
  actor: Actor,
  toolId: ToolId,
  input: ToolInput,
): Promise<void> {
  const tool = (await deps.tools.get(toolId)) ?? notFound("tool");
  authorize(canEditTool(actor, tool), "You can only edit your own listings.");
  await deps.tools.update(tool.id, normalizeToolInput(input));
}
