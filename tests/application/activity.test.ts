import { beforeEach, describe, expect, it } from "vitest";
import { getLoanActivity, reminderTypeFor } from "../../convex/application/loans/activity";
import type { AutomationEvent } from "../../convex/application/ports";
import { DomainError } from "../../convex/domain/errors";
import type { LoanId, ToolId, UserId } from "../../convex/domain/ids";
import type { Loan } from "../../convex/domain/loan";
import type { Actor } from "../../convex/domain/user";
import { d } from "../fakes/fixedClock";
import { InMemoryAutomation } from "../fakes/inMemoryDelivery";
import { InMemoryLoanRepo } from "../fakes/inMemoryToolRepo";

const owner: Actor = { id: "u_owner" as UserId, role: "user" };
const borrower: Actor = { id: "u_borrower" as UserId, role: "user" };
const stranger: Actor = { id: "u_stranger" as UserId, role: "user" };
const admin: Actor = { id: "u_admin" as UserId, role: "admin" };

let loans: InMemoryLoanRepo;
let automation: InMemoryAutomation;
let loan: Loan;

const event = (e: Partial<AutomationEvent> & Pick<AutomationEvent, "type" | "idempotencyKey" | "createdAt">) =>
  automation.insert({ loanId: loan.id, payloadHash: null, channel: null, detail: null, ...e });

beforeEach(() => {
  loans = new InMemoryLoanRepo();
  automation = new InMemoryAutomation();
  loan = loans.add({
    toolId: "t1" as ToolId,
    ownerId: owner.id,
    borrowerId: borrower.id,
    startDate: d("2026-06-01"),
    endDate: d("2026-06-05"),
    status: "approved",
    createdAt: 1_000,
    decidedAt: 2_000,
  });
});

const activity = (who: Actor, id: LoanId = loan.id) => getLoanActivity({ loans, automation }, who, id);

describe("loan activity timeline", () => {
  it("merges people's actions and automation, oldest first", async () => {
    await event({ type: "notification_sent", idempotencyKey: "evt_2", detail: "loan.approved", createdAt: 2_500 });
    await event({ type: "notification_sent", idempotencyKey: "evt_1", detail: "loan.requested", createdAt: 1_500 });
    await event({ type: "reminder_sent", idempotencyKey: `${loan.id}:2026-06-04`, createdAt: 9_000 });

    expect(await activity(borrower)).toEqual([
      { kind: "requested", at: 1_000 },
      { kind: "notified", at: 1_500, to: "owner", about: "loan.requested" },
      { kind: "approved", at: 2_000 },
      { kind: "notified", at: 2_500, to: "borrower", about: "loan.approved" },
      { kind: "reminder_sent", at: 9_000, to: "borrower", reminder: "due_tomorrow" },
    ]);
  });

  it("names each reminder from its day; the escalation goes to the owner", async () => {
    await event({ type: "reminder_sent", idempotencyKey: `${loan.id}:2026-06-09`, createdAt: 5 });
    await event({ type: "reminder_failed", idempotencyKey: `${loan.id}:2026-06-08`, createdAt: 4 });
    const entries = await activity(owner);
    expect(entries).toContainEqual({ kind: "reminder_sent", at: 5, to: "owner", reminder: "escalation" });
    expect(entries).toContainEqual({ kind: "reminder_failed", at: 4, to: "borrower", reminder: "overdue" });
  });

  it("never exposes error text, and shows a delayed email as retrying", async () => {
    await event({ type: "notification_failed", idempotencyKey: "evt_3", detail: "loan.approved: HTTP 503 bob@example.com", createdAt: 3_000 });
    const entries = await activity(borrower);
    expect(entries).toContainEqual({ kind: "notify_delayed", at: 3_000, to: "borrower", about: "loan.approved" });
    expect(JSON.stringify(entries)).not.toContain("503");
    expect(JSON.stringify(entries)).not.toContain("@");
  });

  it("shows automation errors to admins only", async () => {
    await event({ type: "automation_error", idempotencyKey: "n8n-execution:9", detail: "boom", createdAt: 4_000 });
    expect((await activity(owner)).some((e) => e.kind === "automation_error")).toBe(false);
    expect(await activity(admin)).toContainEqual({ kind: "automation_error", at: 4_000 });
  });

  it("records each status change once, with its own timestamp", async () => {
    await loans.updateStatus(loan.id, "returned", 7_000);
    expect((await activity(owner)).map((e) => e.kind)).toEqual(["requested", "approved", "returned"]);

    const declined = loans.add({ ...loan, status: "pending", decidedAt: undefined });
    await loans.updateStatus(declined.id, "declined", 3_000);
    expect((await activity(borrower, declined.id)).map((e) => e.kind)).toEqual(["requested", "declined"]);
  });

  it("ignores notification rows it can't interpret", async () => {
    await event({ type: "notification_sent", idempotencyKey: "evt_x", detail: "loan.exploded", createdAt: 1_200 });
    expect((await activity(owner)).map((e) => e.kind)).toEqual(["requested", "approved"]);
  });

  it("is only for the two people and admins", async () => {
    await expect(activity(stranger)).rejects.toSatisfy((e) => e instanceof DomainError && e.code === "FORBIDDEN");
    await expect(activity(owner, "nope" as LoanId)).rejects.toSatisfy((e) => e instanceof DomainError && e.code === "NOT_FOUND");
  });

  it("reminderTypeFor maps the cadence days", () => {
    const l = { endDate: d("2026-06-05") };
    expect(["2026-06-04", "2026-06-05", "2026-06-08", "2026-06-09", "2026-06-06"].map((day) => reminderTypeFor(l, d(day)))).toEqual([
      "due_tomorrow",
      "due_today",
      "overdue",
      "escalation",
      "other",
    ]);
  });
});
