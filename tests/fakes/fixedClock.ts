import type { Clock } from "../../convex/application/ports";
import { isoDateFromTimestamp, type IsoDate } from "../../convex/domain/isoDate";

/** Deterministic Clock for tests. */
export function fixedClock(isoInstant: string): Clock {
  const ms = Date.parse(isoInstant);
  return { now: () => ms, today: () => isoDateFromTimestamp(ms), random: () => 0.5 };
}

/** Shorthand for typed dates in tests. */
export const d = (value: string) => value as IsoDate;
