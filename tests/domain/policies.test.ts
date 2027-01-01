import { describe, expect, it } from "vitest";
import type { LoanId, ToolId, UserId } from "../../convex/domain/ids";
import type { Loan } from "../../convex/domain/loan";
import { isAvailable, normalizeToolInput, type Tool } from "../../convex/domain/tool";
import {
  canCancel,
  canDecide,
  canEditTool,
  canMarkReturned,
  canRemoveTool,
  canRequestLoan,
  canSetTrustedLender,
  canViewAllLoans,
  canViewLoan,
  type Actor,
} from "../../convex/domain/user";
import { DomainError } from "../../convex/domain/errors";
import { d } from "../fakes/fixedClock";

const owner: Actor = { id: "u_owner" as UserId, role: "user" };
const borrower: Actor = { id: "u_borrower" as UserId, role: "user" };
const stranger: Actor = { id: "u_stranger" as UserId, role: "user" };
const admin: Actor = { id: "u_admin" as UserId, role: "admin" };

const tool: Tool = {
  id: "t_1" as ToolId,
  ownerId: owner.id,
  name: "Drill",
  category: "power_tools",
  condition: "good",
  description: "",
  isListed: true,
};

const loan = (overrides: Partial<Loan> = {}): Loan => ({
  id: "l_1" as LoanId,
  toolId: tool.id,
  ownerId: owner.id,
  borrowerId: borrower.id,
  startDate: d("2026-06-05"),
  endDate: d("2026-06-10"),
  status: "approved",
  createdAt: 0,
  ...overrides,
});

describe("RBAC policies (PLAN.md §5)", () => {
  // [policy, owner, borrower, stranger, admin]
  const matrix: Array<[string, (a: Actor) => boolean, boolean, boolean, boolean, boolean]> = [
    ["edit tool", (a) => canEditTool(a, tool), true, false, false, false],
    ["remove tool", (a) => canRemoveTool(a, tool), true, false, false, true],
    ["request loan", (a) => canRequestLoan(a, tool), false, true, true, true],
    ["approve/decline", (a) => canDecide(a, tool), true, false, false, false],
    ["mark returned", (a) => canMarkReturned(a, tool), true, false, false, true],
    ["cancel request", (a) => canCancel(a, loan()), false, true, false, false],
    ["view loan", (a) => canViewLoan(a, loan()), true, true, false, true],
    ["view all loans", (a) => canViewAllLoans(a), false, false, false, true],
    ["set Trusted Lender", (a) => canSetTrustedLender(a), false, false, false, true],
  ];

  it.each(matrix)("%s", (_name, policy, o, b, s, a) => {
    expect([policy(owner), policy(borrower), policy(stranger), policy(admin)]).toEqual([o, b, s, a]);
  });

  it("can't request an unlisted tool", () => {
    expect(canRequestLoan(borrower, { ...tool, isListed: false })).toBe(false);
  });
});

describe("isAvailable", () => {
  it("is available with no loans", () => {
    expect(isAvailable(tool, [], d("2026-06-01"))).toBe(true);
  });

  it("is available before an approved loan starts", () => {
    expect(isAvailable(tool, [loan()], d("2026-06-04"))).toBe(true);
  });

  it("is unavailable during an approved loan and while it is overdue", () => {
    expect(isAvailable(tool, [loan()], d("2026-06-05"))).toBe(false);
    expect(isAvailable(tool, [loan()], d("2026-06-20"))).toBe(false);
  });

  it("is available again once returned, and pending requests don't block it", () => {
    expect(isAvailable(tool, [loan({ status: "returned" })], d("2026-06-07"))).toBe(true);
    expect(isAvailable(tool, [loan({ status: "pending" })], d("2026-06-07"))).toBe(true);
  });

  it("is never available when unlisted", () => {
    expect(isAvailable({ ...tool, isListed: false }, [], d("2026-06-01"))).toBe(false);
  });
});

describe("normalizeToolInput", () => {
  const input = { name: "  Ladder ", category: "hand_tools" as const, condition: "fair" as const, description: " 3m " };

  it("trims fields", () => {
    expect(normalizeToolInput(input)).toEqual({ ...input, name: "Ladder", description: "3m" });
  });

  it("rejects a blank name with a field-level error", () => {
    try {
      normalizeToolInput({ ...input, name: "   " });
      expect.unreachable();
    } catch (e) {
      expect((e as DomainError).field).toBe("name");
    }
  });
});

describe("contact details (privacy, PLAN.md §2.3)", () => {
  it("are shared only while a loan is approved", async () => {
    const { contactVisible, LOAN_STATUSES } = await import("../../convex/domain/loan");
    expect(LOAN_STATUSES.filter(contactVisible)).toEqual(["approved"]);
  });
});
