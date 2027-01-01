import { describe, expect, it } from "vitest";
import { MAX_LOAN_DAYS, contains, createDateRange, overlaps } from "../../convex/domain/dateRange";
import { DomainError } from "../../convex/domain/errors";
import { isIsoDate } from "../../convex/domain/isoDate";
import { d } from "../fakes/fixedClock";

const today = d("2026-06-01");

function validationField(run: () => unknown): string | undefined {
  try {
    run();
  } catch (e) {
    expect(e).toBeInstanceOf(DomainError);
    expect((e as DomainError).code).toBe("VALIDATION");
    return (e as DomainError).field;
  }
  throw new Error("expected a validation error");
}

describe("createDateRange", () => {
  it("accepts a same-day loan starting today", () => {
    expect(createDateRange("2026-06-01", "2026-06-01", today)).toEqual({ start: "2026-06-01", end: "2026-06-01" });
  });

  it("rejects a start date in the past", () => {
    expect(validationField(() => createDateRange("2026-05-31", "2026-06-02", today))).toBe("startDate");
  });

  it("rejects an end date before the start date", () => {
    expect(validationField(() => createDateRange("2026-06-05", "2026-06-04", today))).toBe("endDate");
  });

  it(`allows exactly ${MAX_LOAN_DAYS} days and rejects one more`, () => {
    expect(() => createDateRange("2026-06-01", "2026-06-30", today)).not.toThrow();
    expect(validationField(() => createDateRange("2026-06-01", "2026-07-01", today))).toBe("endDate");
  });

  it("rejects dates that don't exist or aren't YYYY-MM-DD", () => {
    expect(validationField(() => createDateRange("2026-02-30", "2026-03-01", today))).toBe("startDate");
    expect(validationField(() => createDateRange("2026-06-02", "06/03/2026", today))).toBe("endDate");
  });
});

describe("isIsoDate", () => {
  it("accepts real dates including leap days", () => {
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
  });
});

describe("overlaps / contains (inclusive)", () => {
  const a = { start: d("2026-06-05"), end: d("2026-06-10") };

  it("treats touching ranges as overlapping (same day can't be lent twice)", () => {
    expect(overlaps(a, { start: d("2026-06-10"), end: d("2026-06-12") })).toBe(true);
    expect(overlaps(a, { start: d("2026-06-01"), end: d("2026-06-05") })).toBe(true);
  });

  it("does not overlap adjacent days", () => {
    expect(overlaps(a, { start: d("2026-06-11"), end: d("2026-06-12") })).toBe(false);
    expect(overlaps(a, { start: d("2026-06-01"), end: d("2026-06-04") })).toBe(false);
  });

  it("contains both endpoints", () => {
    expect(contains(a, d("2026-06-05"))).toBe(true);
    expect(contains(a, d("2026-06-10"))).toBe(true);
    expect(contains(a, d("2026-06-11"))).toBe(false);
  });
});
