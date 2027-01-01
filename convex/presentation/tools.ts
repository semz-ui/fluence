import { v } from "convex/values";
import { createTool } from "../application/tools/createTool";
import { deleteTool } from "../application/tools/deleteTool";
import { getToolForEdit, listBoard, listMyTools, listPublicBoard } from "../application/tools/queries";
import { updateTool } from "../application/tools/updateTool";
import type { ToolId } from "../domain/ids";
import { parseIsoDate } from "../domain/isoDate";
import type { Id } from "../_generated/dataModel";
import { categoryValidator, conditionValidator } from "../schema";
import { makeDeps, makeReadDeps } from "../lib/container";
import { authedMutation, authedQuery, publicQuery } from "./_builders";
import { toEditableToolDTO, toPublicToolDTO, toToolDTO } from "./mappers";

/** Queries can't read the clock, so the client passes its (UTC) day. */
const today = v.string();

const toolInput = {
  name: v.string(),
  category: categoryValidator,
  condition: conditionValidator,
  description: v.string(),
};

const toToolId = (id: Id<"tools">) => id as string as ToolId;

// ── Queries ──────────────────────────────────────────────────────────────────

/** Anonymous landing page: available tools, name + category only. */
export const listPublic = publicQuery({
  args: { today },
  handler: async (ctx, args) => {
    const tools = await listPublicBoard(makeReadDeps(ctx), parseIsoDate(args.today, "today"));
    return tools.map(toPublicToolDTO);
  },
});

/** Signed-in board: all listed tools with availability, filterable by category. */
export const listAll = authedQuery({
  args: { today, category: v.optional(categoryValidator) },
  handler: async (ctx, args) => {
    const entries = await listBoard(makeReadDeps(ctx), parseIsoDate(args.today, "today"), args.category);
    return entries.map((entry) => toToolDTO(entry, ctx.actor));
  },
});

/** "My listings". */
export const listMine = authedQuery({
  args: { today },
  handler: async (ctx, args) => {
    const entries = await listMyTools(makeReadDeps(ctx), ctx.actor, parseIsoDate(args.today, "today"));
    return entries.map((entry) => toToolDTO(entry, ctx.actor));
  },
});

/** One of the caller's own listings, for the edit form. */
export const getForEdit = authedQuery({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) =>
    toEditableToolDTO(await getToolForEdit(makeReadDeps(ctx), ctx.actor, toToolId(args.toolId))),
});

// ── Mutations ────────────────────────────────────────────────────────────────

export const create = authedMutation({
  args: toolInput,
  handler: async (ctx, input): Promise<Id<"tools">> => {
    const id = await createTool(makeDeps(ctx), ctx.actor, input);
    return id as string as Id<"tools">;
  },
});

export const update = authedMutation({
  args: { toolId: v.id("tools"), ...toolInput },
  handler: async (ctx, { toolId, ...input }) => updateTool(makeDeps(ctx), ctx.actor, toToolId(toolId), input),
});

export const remove = authedMutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => deleteTool(makeDeps(ctx), ctx.actor, toToolId(toolId)),
});
