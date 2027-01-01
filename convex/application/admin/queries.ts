/**
 * Admin read side. Every function authorizes first, even though the admin
 * builders already require the role: the rule lives in the domain, and the
 * builder is a second lock, not the only one (defense in depth).
 */
import { authorize } from "../../domain/errors";
import type { IsoDate } from "../../domain/isoDate";
import { LOAN_STATUSES, displayStatus, isOverdue, type Loan, type LoanDisplayStatus, type LoanStatus } from "../../domain/loan";
import type { Tool } from "../../domain/tool";
import { canModerate, canViewAllLoans, type Actor, type User } from "../../domain/user";
import type { FailedDelivery, LoanReader, OutboxReader, ToolReader, UserReader } from "../ports";
import { listBoard } from "../tools/queries";

export const ADMIN_LOAN_LIMIT = 200;

async function namesOf(users: UserReader, ids: Iterable<string>): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const id of new Set(ids)) {
    const user = await users.get(id as User["id"]);
    names.set(id, user?.name ?? "A former member");
  }
  return names;
}

export interface AdminToolEntry {
  tool: Tool;
  available: boolean;
  ownerName: string;
  ownerTrusted: boolean;
}

export async function adminListTools(
  deps: { tools: ToolReader; loans: LoanReader; users: UserReader },
  actor: Actor,
  today: IsoDate,
): Promise<AdminToolEntry[]> {
  authorize(canModerate(actor));
  const board = await listBoard(deps, today);
  const names = await namesOf(deps.users, board.map((e) => e.tool.ownerId));
  return board
    .map((e) => ({ ...e, ownerName: names.get(e.tool.ownerId)! }))
    .sort((a, b) => a.tool.name.localeCompare(b.tool.name));
}

export type AdminLoanFilter = LoanStatus | "overdue";

export interface AdminLoanEntry {
  loan: Loan;
  toolName: string;
  ownerName: string;
  borrowerName: string;
  display: LoanDisplayStatus;
}

export async function adminListLoans(
  deps: { tools: ToolReader; loans: LoanReader; users: UserReader },
  actor: Actor,
  today: IsoDate,
  filter?: AdminLoanFilter,
): Promise<AdminLoanEntry[]> {
  authorize(canViewAllLoans(actor), "Only admins can see every loan.");

  let loans: Loan[];
  if (filter === "overdue") {
    loans = (await deps.loans.listByStatus("approved")).filter((l) => isOverdue(l, today));
  } else if (filter) {
    loans = await deps.loans.listByStatus(filter);
  } else {
    loans = (await Promise.all(LOAN_STATUSES.map((s) => deps.loans.listByStatus(s)))).flat();
  }
  loans = loans.sort((a, b) => b.createdAt - a.createdAt).slice(0, ADMIN_LOAN_LIMIT);

  const names = await namesOf(deps.users, loans.flatMap((l) => [l.ownerId, l.borrowerId]));
  const toolNames = new Map<string, string>();
  for (const id of new Set(loans.map((l) => l.toolId))) {
    toolNames.set(id, (await deps.tools.getForHistory(id))?.name ?? "Removed tool");
  }
  return loans.map((loan) => ({
    loan,
    toolName: toolNames.get(loan.toolId)!,
    ownerName: names.get(loan.ownerId)!,
    borrowerName: names.get(loan.borrowerId)!,
    display: displayStatus(loan, today),
  }));
}

export async function adminListUsers(deps: { users: UserReader }, actor: Actor): Promise<User[]> {
  authorize(canModerate(actor));
  return (await deps.users.listAll()).sort((a, b) => a.name.localeCompare(b.name));
}

export async function adminListFailedDeliveries(deps: { outbox: OutboxReader }, actor: Actor): Promise<FailedDelivery[]> {
  authorize(canModerate(actor));
  return deps.outbox.listFailed();
}
