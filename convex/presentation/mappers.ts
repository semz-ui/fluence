/**
 * Entity → DTO mappers. DTOs are the only shapes sent to clients, and each one
 * carries just the fields its view needs (PLAN.md §2.3). Owner identity never
 * appears in tool DTOs: borrowers see only whether the lender is trusted.
 */
import type { LoanView } from "../application/loans/queries";
import type { AdminLoanEntry, AdminToolEntry } from "../application/admin/queries";
import type { FailedDelivery } from "../application/ports";
import type { BoardEntry } from "../application/tools/queries";
import { contactVisible, daysOverdue, type LoanDisplayStatus } from "../domain/loan";
import type { IsoDate } from "../domain/isoDate";
import type { Actor, User } from "../domain/user";
import type { Tool } from "../domain/tool";
import type { Id } from "../_generated/dataModel";
import type { ActivityEntry } from "../application/loans/activity";

export interface MeDTO {
  id: string;
  name: string;
  role: User["role"];
  trustedLender: boolean;
}

export function toMeDTO(user: User): MeDTO {
  return { id: user.id, name: user.name, role: user.role, trustedLender: user.trustedLender };
}

/** Public board: name and category ONLY. No id, owner, description or condition. */
export interface PublicToolDTO {
  name: string;
  category: Tool["category"];
}

export function toPublicToolDTO(tool: Tool): PublicToolDTO {
  return { name: tool.name, category: tool.category };
}

/** Signed-in board and "My listings". */
export interface ToolDTO {
  id: Id<"tools">;
  name: string;
  category: Tool["category"];
  condition: Tool["condition"];
  description: string;
  available: boolean;
  isMine: boolean;
  lenderTrusted: boolean;
}

export function toToolDTO(entry: BoardEntry, actor: Actor): ToolDTO {
  const { tool } = entry;
  return {
    id: tool.id as string as Id<"tools">,
    name: tool.name,
    category: tool.category,
    condition: tool.condition,
    description: tool.description,
    available: entry.available,
    isMine: tool.ownerId === actor.id,
    lenderTrusted: entry.ownerTrusted,
  };
}

/** Edit form. */
export interface EditableToolDTO {
  id: Id<"tools">;
  name: string;
  category: Tool["category"];
  condition: Tool["condition"];
  description: string;
}

export function toEditableToolDTO(tool: Tool): EditableToolDTO {
  return {
    id: tool.id as string as Id<"tools">,
    name: tool.name,
    category: tool.category,
    condition: tool.condition,
    description: tool.description,
  };
}

/**
 * One loan as either person sees it. The other person's email appears only
 * while the loan is approved (domain rule `contactVisible`); otherwise just a name.
 */
/** A loan's activity timeline, oldest first (see application/loans/activity.ts). */
export type LoanActivityDTO = ActivityEntry[];
export type { ActivityEntry, Party, ReminderType } from "../application/loans/activity";

export interface LoanRowDTO {
  id: Id<"loans">;
  toolName: string;
  toolCategory: Tool["category"] | null;
  toolDeleted: boolean;
  startDate: string;
  endDate: string;
  status: LoanDisplayStatus;
  daysOverdue: number;
  message: string | null;
  createdAt: number;
  counterpart: { name: string; email: string | null };
}

export interface LoanGroupsDTO {
  pending: LoanRowDTO[];
  approved: LoanRowDTO[];
  history: LoanRowDTO[];
}

export function toLoanRowDTO(view: LoanView, today: IsoDate): LoanRowDTO {
  const { loan, tool, counterpart } = view;
  return {
    id: loan.id as string as Id<"loans">,
    toolName: tool?.name ?? "Removed tool",
    toolCategory: tool?.category ?? null,
    toolDeleted: tool === null || !tool.isListed,
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: view.display,
    daysOverdue: daysOverdue(loan, today),
    message: loan.message ?? null,
    createdAt: loan.createdAt,
    counterpart: {
      name: counterpart?.name ?? "A former member",
      email: contactVisible(loan.status) ? (counterpart?.email ?? null) : null,
    },
  };
}

// ── Admin ────────────────────────────────────────────────────────────────────

export interface AdminToolDTO {
  id: Id<"tools">;
  name: string;
  category: Tool["category"];
  available: boolean;
  ownerName: string;
  ownerTrusted: boolean;
}

export const toAdminToolDTO = (e: AdminToolEntry): AdminToolDTO => ({
  id: e.tool.id as string as Id<"tools">,
  name: e.tool.name,
  category: e.tool.category,
  available: e.available,
  ownerName: e.ownerName,
  ownerTrusted: e.ownerTrusted,
});

/** Admins see names, not contact details: moderation doesn't need them (least privilege). */
export interface AdminLoanDTO {
  id: Id<"loans">;
  toolName: string;
  ownerName: string;
  borrowerName: string;
  startDate: string;
  endDate: string;
  status: LoanDisplayStatus;
  daysOverdue: number;
  createdAt: number;
}

export const toAdminLoanDTO = (e: AdminLoanEntry, today: IsoDate): AdminLoanDTO => ({
  id: e.loan.id as string as Id<"loans">,
  toolName: e.toolName,
  ownerName: e.ownerName,
  borrowerName: e.borrowerName,
  startDate: e.loan.startDate,
  endDate: e.loan.endDate,
  status: e.display,
  daysOverdue: daysOverdue(e.loan, today),
  createdAt: e.loan.createdAt,
});

/** Email is shown so an admin can tell two "Alex"es apart before marking one trusted. */
export interface AdminUserDTO {
  id: Id<"users">;
  name: string;
  email: string | null;
  role: User["role"];
  trustedLender: boolean;
}

export const toAdminUserDTO = (u: User): AdminUserDTO => ({
  id: u.id as string as Id<"users">,
  name: u.name,
  email: u.email,
  role: u.role,
  trustedLender: u.trustedLender,
});

export interface FailedDeliveryDTO {
  id: Id<"outbox">;
  type: FailedDelivery["type"];
  loanId: Id<"loans">;
  attempts: number;
  lastStatus: number | null;
  lastError: string | null;
  createdAt: number;
}

export const toFailedDeliveryDTO = (d: FailedDelivery): FailedDeliveryDTO => ({
  id: d.id as Id<"outbox">,
  type: d.type,
  loanId: d.loanId as string as Id<"loans">,
  attempts: d.attempts,
  lastStatus: d.lastStatus,
  lastError: d.lastError,
  createdAt: d.createdAt,
});
