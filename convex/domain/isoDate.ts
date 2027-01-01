import { invalid } from "./errors";

/**
 * A calendar date as "YYYY-MM-DD". Loans are day-based, so we avoid timestamps
 * and timezones in the domain. ISO dates also sort correctly as strings.
 *
 * "Today" is always supplied from outside (a query argument or the Clock port in
 * mutations), never read from the system clock here: Convex queries must not read
 * the time (PLAN.md §2.4).
 */
export type IsoDate = string & { readonly __isoDate: true };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): value is IsoDate {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function parseIsoDate(value: string, field = "date"): IsoDate {
  if (!isIsoDate(value)) invalid(`Enter a real date in the format YYYY-MM-DD.`, field);
  return value;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10) as IsoDate;
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** UTC calendar date for an epoch-millisecond timestamp. LendLoop uses a fixed UTC day. */
export function isoDateFromTimestamp(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10) as IsoDate;
}
