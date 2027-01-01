import { useState } from "react";

/**
 * LendLoop's calendar day is the fixed UTC day (same as the server's Clock and
 * the n8n schedule). Convex queries can't read the clock, so clients pass this in.
 */
export function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Today's UTC date, fixed for the lifetime of the component. */
export function useToday(): string {
  const [today] = useState(utcToday);
  return today;
}
