import type { UserId } from "./ids";
import type { Loan } from "./loan";
import type { Tool } from "./tool";

export const ROLES = ["user", "admin"] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  readonly id: UserId;
  readonly tokenIdentifier: string;
  readonly name: string;
  readonly email: string | null;
  readonly role: Role;
  readonly trustedLender: boolean;
}

/** The signed-in user performing an action. Built by the auth builders. */
export interface Actor {
  readonly id: UserId;
  readonly role: Role;
}

export const isAdmin = (actor: Actor): boolean => actor.role === "admin";

// ── Policies ─────────────────────────────────────────────────────────────────
// Pure functions: who may do what to which resource (PLAN.md §5).
// Use cases call these; the builders only establish WHO the actor is.

const ownsTool = (actor: Actor, tool: Pick<Tool, "ownerId">) => tool.ownerId === actor.id;

/** Edit details of a listing: owner only. */
export const canEditTool = (actor: Actor, tool: Pick<Tool, "ownerId">) => ownsTool(actor, tool);

/** Delete/remove a listing: owner, or an admin (moderation). */
export const canRemoveTool = (actor: Actor, tool: Pick<Tool, "ownerId">) => ownsTool(actor, tool) || isAdmin(actor);

/** Ask to borrow: any signed-in user, but not their own tool, and only listed tools. */
export const canRequestLoan = (actor: Actor, tool: Pick<Tool, "ownerId" | "isListed">) =>
  tool.isListed && !ownsTool(actor, tool);

/** Approve or decline: the tool's owner only. */
export const canDecide = (actor: Actor, tool: Pick<Tool, "ownerId">) => ownsTool(actor, tool);

/** Mark returned: the tool's owner, or an admin resolving a dispute. */
export const canMarkReturned = (actor: Actor, tool: Pick<Tool, "ownerId">) => ownsTool(actor, tool) || isAdmin(actor);

/** Cancel a pending request: the borrower who made it. */
export const canCancel = (actor: Actor, loan: Pick<Loan, "borrowerId">) => loan.borrowerId === actor.id;

/** See a loan: its borrower, the tool's owner, or an admin. */
export const canViewLoan = (actor: Actor, loan: Pick<Loan, "borrowerId" | "ownerId">) =>
  loan.borrowerId === actor.id || loan.ownerId === actor.id || isAdmin(actor);

/** Admin-only powers. */
export const canViewAllLoans = (actor: Actor) => isAdmin(actor);
export const canSetTrustedLender = (actor: Actor) => isAdmin(actor);
/** Admin-only screens: every user, every listing, failed deliveries. */
export const canModerate = (actor: Actor) => isAdmin(actor);
