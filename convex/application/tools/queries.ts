/**
 * Read side for tools (light CQRS, PLAN.md §3.2): no invariants to protect,
 * just shaping data for each screen. `today` is always passed in; queries
 * never read the clock.
 */
import { authorize, notFound } from "../../domain/errors";
import type { ToolId } from "../../domain/ids";
import type { IsoDate } from "../../domain/isoDate";
import { isAvailable, type Category, type Tool } from "../../domain/tool";
import { canEditTool, type Actor } from "../../domain/user";
import type { LoanReader, ToolReader, UserReader } from "../ports";

export interface BoardEntry {
  tool: Tool;
  available: boolean;
  ownerTrusted: boolean;
}

const byName = (a: Tool, b: Tool) => a.name.localeCompare(b.name);

async function withAvailability(
  loans: LoanReader,
  tools: Tool[],
  today: IsoDate,
): Promise<Array<{ tool: Tool; available: boolean }>> {
  return Promise.all(
    tools.map(async (tool) => ({
      tool,
      available: isAvailable(tool, await loans.listByToolAndStatus(tool.id, "approved"), today),
    })),
  );
}

/** Public board: available tools only. Callers expose just name and category. */
export async function listPublicBoard(
  deps: { tools: ToolReader; loans: LoanReader },
  today: IsoDate,
): Promise<Tool[]> {
  const rows = await withAvailability(deps.loans, await deps.tools.listListed(), today);
  return rows.filter((r) => r.available).map((r) => r.tool).sort(byName);
}

/** Signed-in board: every listed tool with availability and the lender's trust badge. */
export async function listBoard(
  deps: { tools: ToolReader; loans: LoanReader; users: UserReader },
  today: IsoDate,
  category?: Category,
): Promise<BoardEntry[]> {
  const rows = await withAvailability(deps.loans, await deps.tools.listListed(category), today);

  const trust = new Map<string, boolean>();
  for (const ownerId of new Set(rows.map((r) => r.tool.ownerId))) {
    trust.set(ownerId, (await deps.users.get(ownerId))?.trustedLender ?? false);
  }

  return rows
    .map((r) => ({ ...r, ownerTrusted: trust.get(r.tool.ownerId) ?? false }))
    .sort((a, b) => Number(b.available) - Number(a.available) || byName(a.tool, b.tool));
}

/** The actor's own listings with availability. */
export async function listMyTools(
  deps: { tools: ToolReader; loans: LoanReader; users: UserReader },
  actor: Actor,
  today: IsoDate,
): Promise<BoardEntry[]> {
  const rows = await withAvailability(deps.loans, await deps.tools.listByOwner(actor.id), today);
  const ownerTrusted = (await deps.users.get(actor.id))?.trustedLender ?? false;
  return rows.map((r) => ({ ...r, ownerTrusted })).sort((a, b) => byName(a.tool, b.tool));
}

/** Load a listing for its edit form: owner only. */
export async function getToolForEdit(deps: { tools: ToolReader }, actor: Actor, toolId: ToolId): Promise<Tool> {
  const tool = (await deps.tools.get(toolId)) ?? notFound("tool");
  authorize(canEditTool(actor, tool), "You can only edit your own listings.");
  return tool;
}
