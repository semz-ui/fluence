import { describe, expect, it } from "vitest";
import { DomainError } from "../../convex/domain/errors";
import {
  LOAN_STATUSES,
  assertTransition,
  canTransition,
  daysOverdue,
  displayStatus,
  isOverdue,
  needsEscalation,
  reminderKey,
  reminderKindFor,
  type LoanStatus,
} from "../../convex/domain/loan";
import type { LoanId } from "../../convex/domain/ids";
import { d } from "../fakes/fixedClock";

describe("loan status transitions", () => {
  const legal: Array<[LoanStatus, LoanStatus]> = [
    ["pending", "approved"],
    ["pending", "declined"],
    ["pending", "cancelled"],
    ["approved", "returned"],
  ];

  it.each(legal)("allows %s → %s", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
    expect(() => assertTransition(from, to)).not.toThrow();
  });

  const illegal = LOAN_STATUSES.flatMap((from) =>
    LOAN_STATUSES.filter((to) => !legal.some(([f, t]) => f === from && t === to)).map(
      (to) => [from, to] as [LoanStatus, LoanStatus],
    ),
  );

  it.each(illegal)("rejects %s → %s with INVALID_TRANSITION", (from, to) => {
    expect(canTransition(from, to)).toBe(false);
    try {
      assertTransition(from, to);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
      expect((e as DomainError).code).toBe("INVALID_TRANSITION");
    }
  });

  it("covers every pair exactly once", () => {
    expect(legal.length + illegal.length).toBe(LOAN_STATUSES.length ** 2);
  });
});

describe("overdue (derived, never stored)", () => {
  const loan = { status: "approved" as const, endDate: d("2026-06-10") };

  it("is not overdue on the end date itself", () => {
    expect(isOverdue(loan, d("2026-06-10"))).toBe(false);
    expect(displayStatus(loan, d("2026-06-10"))).toBe("approved");
  });

  it("is overdue the day after the end date", () => {
    expect(isOverdue(loan, d("2026-06-11"))).toBe(true);
    expect(daysOverdue(loan, d("2026-06-11"))).toBe(1);
    expect(displayStatus(loan, d("2026-06-11"))).toBe("overdue");
  });

  it("is never overdue unless approved", () => {
    for (const status of ["pending", "declined", "cancelled", "returned"] as const) {
      expect(isOverdue({ status, endDate: d("2026-06-10") }, d("2026-07-01"))).toBe(false);
    }
  });
});

describe("reminder cadence", () => {
  const loan = { status: "approved" as const, endDate: d("2026-06-10") };
  const kindOn = (day: string) => reminderKindFor(loan, d(day));

  it("sends exactly three reminders: day before, due day, 3 days overdue", () => {
    expect(kindOn("2026-06-08")).toBeNull();
    expect(kindOn("2026-06-09")).toBe("due_tomorrow");
    expect(kindOn("2026-06-10")).toBe("due_today");
    expect(kindOn("2026-06-11")).toBeNull();
    expect(kindOn("2026-06-12")).toBeNull();
    expect(kindOn("2026-06-13")).toBe("overdue");
    expect(kindOn("2026-06-14")).toBeNull();
    expect(kindOn("2026-06-30")).toBeNull();
  });

  it("escalates to people from 4 days overdue instead of emailing again", () => {
    expect(needsEscalation(loan, d("2026-06-13"))).toBe(false);
    expect(needsEscalation(loan, d("2026-06-14"))).toBe(true);
  });

  it("sends nothing for loans that aren't approved", () => {
    expect(reminderKindFor({ status: "returned", endDate: d("2026-06-10") }, d("2026-06-10"))).toBeNull();
  });

  it("keys reminders by loan and day", () => {
    expect(reminderKey("loan_1" as LoanId, d("2026-06-10"))).toBe("loan_1:2026-06-10");
  });

  it("handles month boundaries", () => {
    const endOfMonth = { status: "approved" as const, endDate: d("2026-07-01") };
    expect(reminderKindFor(endOfMonth, d("2026-06-30"))).toBe("due_tomorrow");
    expect(reminderKindFor(endOfMonth, d("2026-07-04"))).toBe("overdue");
  });
});
