import { invalid } from "./errors";
import { daysBetween, parseIsoDate, type IsoDate } from "./isoDate";

/** Longest loan we accept, so one borrower can't block a tool indefinitely. */
export const MAX_LOAN_DAYS = 30;

/** An inclusive range of calendar days. Construct with `createDateRange` to validate. */
export interface DateRange {
  readonly start: IsoDate;
  readonly end: IsoDate;
}

/**
 * Validates a borrower-chosen range: real dates, not in the past, end on or
 * after start, and no longer than MAX_LOAN_DAYS (inclusive of both days).
 */
export function createDateRange(start: string, end: string, today: IsoDate): DateRange {
  const s = parseIsoDate(start, "startDate");
  const e = parseIsoDate(end, "endDate");
  if (s < today) invalid("The start date can't be in the past.", "startDate");
  if (e < s) invalid("The end date must be on or after the start date.", "endDate");
  if (daysBetween(s, e) + 1 > MAX_LOAN_DAYS) {
    invalid(`Loans can be at most ${MAX_LOAN_DAYS} days.`, "endDate");
  }
  return { start: s, end: e };
}

/** True when the two inclusive ranges share at least one day. */
export function overlaps(a: DateRange, b: DateRange): boolean {
  return a.start <= b.end && b.start <= a.end;
}

export function contains(range: DateRange, day: IsoDate): boolean {
  return range.start <= day && day <= range.end;
}
