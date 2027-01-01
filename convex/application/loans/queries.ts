/**
 * Read side for loans. Each list is assembled from index reads per status;
 * `today` is passed in so overdue can be derived without reading the clock.
 */
import { notFound } from "../../domain/errors";
import type { ToolId, UserId } from "../../domain/ids";
import type { IsoDate } from "../../domain/isoDate";
import { LOAN_STATUSES, displayStatus, type Loan, type LoanDisplayStatus, type LoanStatus } from "../../domain/loan";
import type { Tool } from "../../domain/tool";
import type { Actor, User } from "../../domain/user";
import type { LoanReader, ToolReader, UserReader } from "../ports";

export interface LoanView {
  loan: Loan;
  tool: Tool | null;
  /** The other person: the lender on "my requests", the borrower on "incoming". */
  counterpart: User | null;
  display: LoanDisplayStatus;
}

export interface LoanGroups {
  /** Waiting for the lender's answer, oldest first. */
  pending: LoanView[];
  /** Approved (including overdue), soonest due first. */
  approved: LoanView[];
  /** Ended: returned, declined, cancelled. Newest first, capped. */
  history: LoanView[];
}

export const HISTORY_LIMIT = 20;

type Deps = { loans: LoanReader; tools: ToolReader; users: UserReader };

async function group(
  deps: Deps,
  listByStatus: (status: LoanStatus) => Promise<Loan[]>,
  counterpartOf: (loan: Loan) => UserId,
  today: IsoDate,
): Promise<LoanGroups> {
  const loans = (await Promise.all(LOAN_STATUSES.map(listByStatus))).flat();

  const tools = new Map<string, Tool | null>();
  const users = new Map<string, User | null>();
  for (const loan of loans) {
    if (!tools.has(loan.toolId)) tools.set(loan.toolId, await deps.tools.getForHistory(loan.toolId));
    const other = counterpartOf(loan);
    if (!users.has(other)) users.set(other, await deps.users.get(other));
  }

  const views = loans.map<LoanView>((loan) => ({
    loan,
    tool: tools.get(loan.toolId) ?? null,
    counterpart: users.get(counterpartOf(loan)) ?? null,
    display: displayStatus(loan, today),
  }));

  return {
    pending: views.filter((v) => v.loan.status === "pending").sort((a, b) => a.loan.createdAt - b.loan.createdAt),
    approved: views
      .filter((v) => v.loan.status === "approved")
      .sort((a, b) => a.loan.endDate.localeCompare(b.loan.endDate)),
    history: views
      .filter((v) => v.loan.status !== "pending" && v.loan.status !== "approved")
      .sort((a, b) => b.loan.createdAt - a.loan.createdAt)
      .slice(0, HISTORY_LIMIT),
  };
}

/** Borrower side: everything I asked for. */
export function listMyRequests(deps: Deps, actor: Actor, today: IsoDate): Promise<LoanGroups> {
  return group(deps, (s) => deps.loans.listByBorrowerAndStatus(actor.id, s), (l) => l.ownerId, today);
}

/** Lender side: requests for my tools. */
export function listIncoming(deps: Deps, actor: Actor, today: IsoDate): Promise<LoanGroups> {
  return group(deps, (s) => deps.loans.listByOwnerAndStatus(actor.id, s), (l) => l.borrowerId, today);
}

/** For the nav badge. */
export async function countIncomingPending(deps: { loans: LoanReader }, actor: Actor): Promise<number> {
  return (await deps.loans.listByOwnerAndStatus(actor.id, "pending")).length;
}

/** Dates a tool is already booked from today on, so borrowers can pick free dates. No identities. */
export async function listBookedRanges(
  deps: { loans: LoanReader; tools: ToolReader },
  toolId: ToolId,
  today: IsoDate,
): Promise<Array<{ start: IsoDate; end: IsoDate }>> {
  const tool = (await deps.tools.get(toolId)) ?? notFound("tool");
  const approved = await deps.loans.listByToolAndStatus(tool.id, "approved");
  return approved
    .filter((l) => l.endDate >= today)
    .map((l) => ({ start: l.startDate, end: l.endDate }))
    .sort((a, b) => a.start.localeCompare(b.start));
}
