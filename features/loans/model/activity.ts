import type { ActivityEntry, Party, ReminderType } from "@/convex/presentation/mappers";
import type { Side } from "./loanRow";

/** One line of a loan's timeline, ready to render. */
export interface ActivityItemVM {
  key: string;
  text: string;
  /** "2 days ago". */
  when: string;
  /** ISO timestamp for <time dateTime> and the tooltip. */
  iso: string;
  /** Problems stand out (with text, never color alone). */
  tone: "default" | "warning";
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const RELATIVE = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * "just now", "5 minutes ago", "3 hours ago", "yesterday", "4 days ago"; a
 * plain date from a week back. `now` is passed in, so this stays pure.
 */
export function formatRelative(at: number, now: number): string {
  const diff = now - at;
  if (diff < MINUTE) return "just now";
  if (diff < HOUR) return RELATIVE.format(-Math.floor(diff / MINUTE), "minute");
  if (diff < DAY) return RELATIVE.format(-Math.floor(diff / HOUR), "hour");
  if (diff < 7 * DAY) return RELATIVE.format(-Math.floor(diff / DAY), "day");
  return DATE.format(new Date(at));
}

const ABOUT: Record<string, string> = {
  "loan.requested": "the new request",
  "loan.approved": "the approval",
  "loan.declined": "the decision",
  "loan.cancelled": "the cancellation",
  "loan.returned": "the return",
};

const REMINDER: Record<Exclude<ReminderType, "escalation">, string> = {
  due_tomorrow: "due back tomorrow",
  due_today: "due back today",
  overdue: "overdue",
  other: "due date",
};

/** Who the person reading is, in the timeline's terms. */
const selfOf = (side: Side): Party => (side === "borrower" ? "borrower" : "owner");

function describe(e: ActivityEntry, side: Side): Pick<ActivityItemVM, "text" | "tone"> {
  const me = selfOf(side);
  const lender = side === "lender";
  const who = (to: Party) => (to === me ? "you" : to === "owner" ? "the owner" : "the borrower");
  const ok = (text: string) => ({ text, tone: "default" as const });
  const warn = (text: string) => ({ text, tone: "warning" as const });

  switch (e.kind) {
    case "requested":
      return ok(lender ? "Request received" : "You sent the request");
    case "approved":
      return ok(lender ? "You approved the request" : "The owner approved");
    case "declined":
      return ok(lender ? "You declined the request" : "The owner declined");
    case "cancelled":
      return ok(lender ? "The borrower cancelled" : "You cancelled the request");
    case "returned":
      return ok(lender ? "You marked it returned" : "Marked returned by the owner");
    case "notified":
      return ok(`Email sent to ${who(e.to)} about ${ABOUT[e.about] ?? "the loan"}`);
    case "notify_delayed":
      return warn(`Email to ${who(e.to)} delayed, retrying automatically`);
    case "reminder_sent":
      if (e.reminder === "escalation") {
        return ok(lender ? "You were asked to follow up personally; automatic reminders stopped" : "The owner was asked to follow up");
      }
      return ok(`Reminder sent to ${who(e.to)}: ${REMINDER[e.reminder]}`);
    case "reminder_failed":
      return warn(`Reminder to ${who(e.to)} couldn't be sent`);
    case "automation_error":
      return warn("Automation problem, admins alerted");
  }
}

export function toActivityItems(entries: ActivityEntry[], side: Side, now: number): ActivityItemVM[] {
  return entries.map((e, i) => ({
    key: `${e.kind}-${e.at}-${i}`,
    ...describe(e, side),
    when: formatRelative(e.at, now),
    iso: new Date(e.at).toISOString(),
  }));
}
