import { describe, expect, it } from "vitest";
import { formatRelative, toActivityItems } from "../../features/loans/model/activity";

const now = Date.parse("2026-06-10T12:00:00Z");
const ago = (ms: number) => now - ms;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("formatRelative", () => {
  it.each([
    [ago(20_000), "just now"],
    [ago(MIN), "1 minute ago"],
    [ago(5 * MIN), "5 minutes ago"],
    [ago(3 * HOUR), "3 hours ago"],
    [ago(DAY), "yesterday"],
    [ago(4 * DAY), "4 days ago"],
    [Date.parse("2026-05-01T09:00:00Z"), "1 May 2026"],
  ])("%s → %s", (at, expected) => {
    expect(formatRelative(at, now)).toBe(expected);
  });
});

describe("activity wording", () => {
  const entries = [
    { kind: "requested" as const, at: ago(3 * DAY) },
    { kind: "notified" as const, at: ago(3 * DAY), to: "owner" as const, about: "loan.requested" as const },
    { kind: "reminder_sent" as const, at: ago(DAY), to: "owner" as const, reminder: "escalation" as const },
    { kind: "notify_delayed" as const, at: ago(HOUR), to: "borrower" as const, about: "loan.approved" as const },
  ];

  it("speaks to the lender as 'you'", () => {
    expect(toActivityItems(entries, "lender", now).map((i) => i.text)).toEqual([
      "Request received",
      "Email sent to you about the new request",
      "You were asked to follow up personally; automatic reminders stopped",
      "Email to the borrower delayed, retrying automatically",
    ]);
  });

  it("speaks to the borrower as 'you', and flags problems", () => {
    const items = toActivityItems(entries, "borrower", now);
    expect(items.map((i) => i.text)).toEqual([
      "You sent the request",
      "Email sent to the owner about the new request",
      "The owner was asked to follow up",
      "Email to you delayed, retrying automatically",
    ]);
    expect(items.map((i) => i.tone)).toEqual(["default", "default", "default", "warning"]);
    expect(items[3]).toMatchObject({ when: "1 hour ago", iso: "2026-06-10T11:00:00.000Z" });
  });
});
