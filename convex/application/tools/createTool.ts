import type { ToolId } from "../../domain/ids";
import { normalizeToolInput, type ToolInput } from "../../domain/tool";
import type { Actor } from "../../domain/user";
import type { Clock, ToolRepo } from "../ports";

/** Any signed-in user can list a tool; they become its owner. */
export async function createTool(
  deps: { tools: ToolRepo; clock: Clock },
  actor: Actor,
  input: ToolInput,
): Promise<ToolId> {
  return deps.tools.insert(actor.id, normalizeToolInput(input), deps.clock.now());
}
