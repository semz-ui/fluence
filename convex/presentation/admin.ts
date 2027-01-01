/**
 * Admin controllers. Every function uses adminQuery/adminMutation (role checked
 * before the handler runs) AND an admin use case that authorizes again.
 */
import { v } from "convex/values";
import { adminListFailedDeliveries, adminListLoans, adminListTools, adminListUsers } from "../application/admin/queries";
import { removeToolAsAdmin } from "../application/admin/removeToolAsAdmin";
import { retryDelivery } from "../application/admin/retryDelivery";
import { setTrustedLender as setTrustedLenderUseCase } from "../application/users/setTrustedLender";
import type { ToolId, UserId } from "../domain/ids";
import { parseIsoDate } from "../domain/isoDate";
import { makeDeps, makeReadDeps } from "../lib/container";
import { loanStatusValidator } from "../schema";
import { adminMutation, adminQuery } from "./_builders";
import { toAdminLoanDTO, toAdminToolDTO, toAdminUserDTO, toFailedDeliveryDTO } from "./mappers";

export const tools = adminQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const today = parseIsoDate(args.today, "today");
    return (await adminListTools(makeReadDeps(ctx), ctx.actor, today)).map(toAdminToolDTO);
  },
});

export const loans = adminQuery({
  args: { today: v.string(), filter: v.optional(v.union(loanStatusValidator, v.literal("overdue"))) },
  handler: async (ctx, args) => {
    const today = parseIsoDate(args.today, "today");
    const entries = await adminListLoans(makeReadDeps(ctx), ctx.actor, today, args.filter);
    return entries.map((e) => toAdminLoanDTO(e, today));
  },
});

export const users = adminQuery({
  args: {},
  handler: async (ctx) => (await adminListUsers(makeReadDeps(ctx), ctx.actor)).map(toAdminUserDTO),
});

export const failedDeliveries = adminQuery({
  args: {},
  handler: async (ctx) => (await adminListFailedDeliveries(makeReadDeps(ctx), ctx.actor)).map(toFailedDeliveryDTO),
});

export const removeTool = adminMutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => removeToolAsAdmin(makeDeps(ctx), ctx.actor, toolId as string as ToolId),
});

export const setTrustedLender = adminMutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) =>
    setTrustedLenderUseCase(makeDeps(ctx), ctx.actor, { userId: userId as string as UserId, trusted }),
});

export const retryFailedDelivery = adminMutation({
  args: { deliveryId: v.id("outbox") },
  handler: async (ctx, { deliveryId }) => retryDelivery(makeDeps(ctx), ctx.actor, deliveryId),
});
