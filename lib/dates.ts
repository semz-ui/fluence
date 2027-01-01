/**
 * Display helpers for LendLoop's calendar dates ("YYYY-MM-DD", fixed UTC days).
 * Formatting in UTC means a date never shifts by a day in someone's time zone.
 */
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const DAY_YEAR = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** "6 Jun", or "6 Jun 2027" when it's not this year. */
export function formatDay(iso: string, today: string): string {
  return (iso.slice(0, 4) === today.slice(0, 4) ? DAY : DAY_YEAR).format(toDate(iso));
}

/** "6 Jun – 8 Jun", or a single day when start = end. */
export function formatRange(start: string, end: string, today: string): string {
  return start === end ? formatDay(start, today) : `${formatDay(start, today)} – ${formatDay(end, today)}`;
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86_400_000);
}

export function addDays(iso: string, days: number): string {
  return new Date(toDate(iso).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** "Due today", "Due tomorrow", "Due in 4 days", "2 days overdue". */
export function dueLabel(endDate: string, today: string): string {
  const days = daysBetween(today, endDate);
  if (days === 0) return "Due back today";
  if (days === 1) return "Due back tomorrow";
  if (days > 1) return `Due back in ${days} days`;
  return `${-days} ${days === -1 ? "day" : "days"} overdue`;
}
