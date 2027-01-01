import type { Clock } from "../application/ports";
import { isoDateFromTimestamp } from "../domain/isoDate";

/**
 * Real clock for mutations and actions. Never use in queries: Convex caches
 * query results, so reading the time there gives stale answers (and is linted).
 * LendLoop uses fixed UTC calendar days everywhere, including n8n's schedule.
 */
export const systemClock: Clock = {
  now: () => Date.now(),
  today: () => isoDateFromTimestamp(Date.now()),
  random: () => Math.random(),
};
