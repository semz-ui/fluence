import { v } from "convex/values";
import { getLoanActivity } from "../application/loans/activity";
import { cancelLoan } from "../application/loans/cancelLoan";
import { decideLoan } from "../application/loans/decideLoan";
import { markReturned } from "../application/loans/markReturned";
import {
  countIncomingPending,
  listBookedRanges,
  listIncoming,
  listMyRequests,
  type LoanGroups,
} from "../application/loans/queries";
import { requestLoan } from "../application/loans/requestLoan";
import type { LoanId, ToolId } from "../domain/ids";
import { parseIsoDate, type IsoDate } from "../domain/isoDate";
import type { Id } from "../_generated/dataModel";
import { makeDeps, makeReadDeps } from "../lib/container";
import { authedMutation, authedQuery } from "./_builders";
import { toLoanRowDTO, type LoanActivityDTO, type LoanGroupsDTO } from "./mappers";

const toLoanId = (id: Id<"loans">) => id as string as LoanId;
const toToolId = (id: Id<"tools">) => id as string as ToolId;

function toGroupsDTO(groups: LoanGroups, today: IsoDate): LoanGroupsDTO {
  return {
    pending: groups.pending.map((v) => toLoanRowDTO(v, today)),
    approved: groups.approved.map((v) => toLoanRowDTO(v, today)),
    history: groups.history.map((v) => toLoanRowDTO(v, today)),
  };
}

// ── Queries ──────────────────────────────────────────────────────────────────

/** "My requests" (borrower side). */
export const listMine = authedQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const today = parseIsoDate(args.today, "today");
    return toGroupsDTO(await listMyRequests(makeReadDeps(ctx), ctx.actor, today), today);
  },
});

/** "Incoming requests" (lender side). */
export const listIncomingRequests = authedQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const today = parseIsoDate(args.today, "today");
    return toGroupsDTO(await listIncoming(makeReadDeps(ctx), ctx.actor, today), today);
  },
});

/** Nav badge: requests waiting for my answer. */
export const incomingPendingCount = authedQuery({
  args: {},
  handler: async (ctx) => countIncomingPending(makeReadDeps(ctx), ctx.actor),
});

/** A loan's timeline (people + automation). Borrower, owner or admin only; no emails or error text. */
export const activity = authedQuery({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }): Promise<LoanActivityDTO> =>
    getLoanActivity(makeReadDeps(ctx), ctx.actor, toLoanId(loanId)),
});

/** Already-booked date ranges for a tool (dates only, no people). */
export const bookedDates = authedQuery({
  args: { toolId: v.id("tools"), today: v.string() },
  handler: async (ctx, args) =>
    listBookedRanges(makeReadDeps(ctx), toToolId(args.toolId), parseIsoDate(args.today, "today")),
});

// ── Mutations ────────────────────────────────────────────────────────────────

export const request = authedMutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string(), message: v.optional(v.string()) },
  handler: async (ctx, { toolId, ...rest }): Promise<Id<"loans">> => {
    const id = await requestLoan(makeDeps(ctx), ctx.actor, { toolId: toToolId(toolId), ...rest });
    return id as string as Id<"loans">;
  },
});

export const decide = authedMutation({
  args: { loanId: v.id("loans"), decision: v.union(v.literal("approved"), v.literal("declined")) },
  handler: async (ctx, { loanId, decision }) =>
    decideLoan(makeDeps(ctx), ctx.actor, { loanId: toLoanId(loanId), decision }),
});

export const cancel = authedMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => cancelLoan(makeDeps(ctx), ctx.actor, toLoanId(loanId)),
});

export const markAsReturned = authedMutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => markReturned(makeDeps(ctx), ctx.actor, toLoanId(loanId)),
});
