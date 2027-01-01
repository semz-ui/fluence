import { beforeEach, describe, expect, it } from "vitest";
import { listDueReminders } from "../../convex/application/reminders/dueReminders";
import { claimDelivery, recordAttempt, sweepOutbox } from "../../convex/application/delivery/delivery";
import { LEASE_MS } from "../../convex/application/delivery/retryPolicy";
import { parseReminderKey, pruneWebhookReceipts, recordAutomationError, recordReminderStatus } from "../../convex/application/automation/writeBacks";
import type { LoanId } from "../../convex/domain/ids";
import { d, fixedClock } from "../fakes/fixedClock";
import { InMemoryAutomation, InMemoryOutbox, InMemoryReceipts, RecordingScheduler } from "../fakes/inMemoryDelivery";
import { InMemoryLoanRepo, InMemoryToolRepo } from "../fakes/inMemoryToolRepo";
import { InMemoryUserRepo } from "../fakes/inMemoryUserRepo";

const clock = fixedClock("2026-06-05T10:00:00Z");
const NOW = clock.now();
let users: InMemoryUserRepo;
let tools: InMemoryToolRepo;
let loans: InMemoryLoanRepo;
let outbox: InMemoryOutbox;
let scheduler: RecordingScheduler;
let automation: InMemoryAutomation;
let receipts: InMemoryReceipts;
let loanId: LoanId;

const deps = () => ({ users, tools, loans, outbox, scheduler, automation, receipts, clock });

beforeEach(async () => {
  users = new InMemoryUserRepo();
  tools = new InMemoryToolRepo();
  loans = new InMemoryLoanRepo();
  outbox = new InMemoryOutbox();
  scheduler = new RecordingScheduler();
  automation = new InMemoryAutomation();
  receipts = new InMemoryReceipts();
  const alice = await users.insert({ tokenIdentifier: "a", name: "Alice", email: "alice@example.com" });
  const bob = await users.insert({ tokenIdentifier: "b", name: "Bob", email: "bob@example.com" });
  const toolId = await tools.insert(alice, { name: "Drill", category: "power_tools", condition: "good", description: "secret notes" });
  loanId = loans.add({ toolId, ownerId: alice, borrowerId: bob, startDate: d("2026-06-04"), endDate: d("2026-06-06"), status: "pending" }).id;
});

describe("claimDelivery", () => {
  it("claims a due row with a lease and builds a minimal payload for the right person", async () => {
    outbox.seed({ id: "o1", loanId, type: "loan.requested" });
    const claim = await claimDelivery(deps(), "o1");
    expect(outbox.rows.get("o1")).toMatchObject({ status: "delivering", leaseUntil: NOW + LEASE_MS });
    if (!claim.claimed) throw new Error("not claimed");
    const payload = JSON.parse(claim.body);
    expect(payload).toEqual({
      v: 1,
      id: "evt_o1",
      type: "loan.requested",
      occurredAt: new Date(0).toISOString(),
      loanId,
      status: "pending",
      toolName: "Drill",
      startDate: "2026-06-04",
      endDate: "2026-06-06",
      recipientName: "Alice", // a request goes to the owner
      recipientEmail: "alice@example.com",
      otherPartyName: "Bob",
    });
    expect(claim.body).not.toContain("bob@example.com"); // never the other person's email
    expect(claim.body).not.toContain("secret notes");
  });

  it("sends approvals to the borrower", async () => {
    outbox.seed({ id: "o1", loanId, type: "loan.approved" });
    const claim = await claimDelivery(deps(), "o1");
    expect(claim.claimed && JSON.parse(claim.body).recipientEmail).toBe("bob@example.com");
  });

  it("skips rows that aren't due, already claimed, or finished", async () => {
    outbox.seed({ id: "later", loanId, nextAttemptAt: NOW + 1 });
    outbox.seed({ id: "leased", loanId, status: "delivering", leaseUntil: NOW + 1 });
    outbox.seed({ id: "done", loanId, status: "delivered" });
    for (const id of ["later", "leased", "done", "missing"]) expect((await claimDelivery(deps(), id)).claimed).toBe(false);
  });

  it("re-claims a row whose lease expired (crashed attempt)", async () => {
    outbox.seed({ id: "stuck", loanId, status: "delivering", leaseUntil: NOW - 1 });
    expect((await claimDelivery(deps(), "stuck")).claimed).toBe(true);
  });
});

describe("recordAttempt", () => {
  beforeEach(() => {
    outbox.seed({ id: "o1", loanId, status: "delivering", leaseUntil: NOW + LEASE_MS });
  });

  it("2xx → delivered, with one activity entry", async () => {
    await recordAttempt(deps(), "o1", { kind: "response", status: 200 });
    expect(outbox.rows.get("o1")).toMatchObject({ status: "delivered", attempts: 1, lastStatus: 200 });
    expect(automation.rows.map((r) => [r.type, r.idempotencyKey, r.loanId])).toEqual([["notification_sent", "evt_o1", loanId]]);
  });

  it("500 → back to pending with backoff, and scheduled", async () => {
    await recordAttempt(deps(), "o1", { kind: "response", status: 500 });
    const row = outbox.rows.get("o1")!;
    expect(row).toMatchObject({ status: "pending", attempts: 1, lastStatus: 500, lastError: "HTTP 500" });
    expect(row.nextAttemptAt).toBeGreaterThan(NOW);
    expect(scheduler.calls).toEqual([{ id: "o1", at: row.nextAttemptAt }]);
    expect(automation.rows).toEqual([]);
  });

  it("400 → failed at once, recorded for admins", async () => {
    await recordAttempt(deps(), "o1", { kind: "response", status: 400 });
    expect(outbox.rows.get("o1")).toMatchObject({ status: "failed", attempts: 1 });
    expect(scheduler.calls).toEqual([]);
    expect(automation.rows[0]).toMatchObject({ type: "notification_failed", idempotencyKey: "evt_o1" });
  });

  it("a success after an admin retry replaces the failure entry", async () => {
    await recordAttempt(deps(), "o1", { kind: "response", status: 401 });
    await outbox.requeue("o1", NOW);
    await outbox.markDelivering("o1", NOW + LEASE_MS);
    await recordAttempt(deps(), "o1", { kind: "response", status: 200 });
    expect(automation.rows.map((r) => r.type)).toEqual(["notification_sent"]);
  });

  it("ignores a late result after the row was re-claimed elsewhere", async () => {
    await outbox.markDelivered("o1", 1, 200);
    await recordAttempt(deps(), "o1", { kind: "response", status: 500 });
    expect(outbox.rows.get("o1")!.status).toBe("delivered");
  });
});

describe("sweepOutbox", () => {
  it("re-dispatches due and stuck rows only", async () => {
    outbox.seed({ id: "due", loanId, nextAttemptAt: NOW });
    outbox.seed({ id: "stuck", loanId, status: "delivering", leaseUntil: NOW - 1 });
    outbox.seed({ id: "later", loanId, nextAttemptAt: NOW + 1000 });
    outbox.seed({ id: "failed", loanId, status: "failed" });
    expect(await sweepOutbox(deps())).toBe(2);
    expect(scheduler.calls.map((c) => c.id).sort()).toEqual(["due", "stuck"]);
  });
});

describe("listDueReminders (cadence lives in Convex)", () => {
  const approve = (endDate: string) => {
    const l = loans.rows.find((x) => x.id === loanId)!;
    loans.rows = [{ ...l, status: "approved", endDate: d(endDate) }];
  };

  it.each([
    ["2026-06-06", "due_tomorrow", "bob@example.com"],
    ["2026-06-05", "due_today", "bob@example.com"],
    ["2026-06-02", "overdue", "bob@example.com"],
    ["2026-06-01", "escalation", "alice@example.com"], // goes to the lender, once
  ])("end %s → %s to %s", async (end, kind, email) => {
    approve(end);
    const [r] = await listDueReminders(deps(), d("2026-06-05"));
    expect(r).toMatchObject({ kind, recipientEmail: email, reminderKey: `${loanId}:2026-06-05` });
  });

  it.each(["2026-06-08", "2026-06-04", "2026-06-03", "2026-05-30"])("end %s → nothing today", async (end) => {
    approve(end);
    expect(await listDueReminders(deps(), d("2026-06-05"))).toEqual([]);
  });

  it("doesn't resend a reminder already recorded as sent today", async () => {
    approve("2026-06-05");
    await automation.insert({ loanId, type: "reminder_sent", idempotencyKey: `${loanId}:2026-06-05`, payloadHash: "h", channel: null, detail: null, createdAt: 0 });
    expect(await listDueReminders(deps(), d("2026-06-05"))).toEqual([]);
  });
});

describe("reminder-status write-back (idempotent by reminderKey)", () => {
  const key = () => `${loanId}:2026-06-05`;
  const send = (webhookId: string, status: "sent" | "failed", payloadHash: string) =>
    recordReminderStatus(deps(), { webhookId, reminderKey: key(), status, payloadHash });

  it("same key twice → one record", async () => {
    expect(await send("w1", "sent", "h1")).toBe("recorded");
    expect(await send("w2", "sent", "h1")).toBe("duplicate");
    expect(automation.rows).toHaveLength(1);
  });

  it("same key, different body → conflict", async () => {
    await send("w1", "sent", "h1");
    expect(await send("w2", "failed", "h2")).toBe("conflict");
    expect(automation.rows[0].type).toBe("reminder_sent");
  });

  it("failed can be upgraded to sent (n8n's retry worked)", async () => {
    await send("w1", "failed", "h1");
    expect(await send("w2", "sent", "h2")).toBe("recorded");
    expect(automation.rows.map((r) => r.type)).toEqual(["reminder_sent"]);
  });

  it("a replayed webhook-id is a no-op", async () => {
    await send("w1", "sent", "h1");
    expect(await send("w1", "failed", "h9")).toBe("duplicate");
  });

  it("rejects keys for unknown loans or bad formats", async () => {
    expect(await recordReminderStatus(deps(), { webhookId: "w", reminderKey: "nope", status: "sent", payloadHash: "h" })).toBe("unknown_loan");
    expect(parseReminderKey("abcdefghij1:2026-02-30")).toBeNull();
    expect(parseReminderKey("abcdefghij1:2026-02-28")).toEqual({ loanId: "abcdefghij1", day: "2026-02-28" });
  });
});

describe("automation errors and receipt pruning", () => {
  it("records once per n8n execution", async () => {
    const input = { workflow: "LendLoop reminders", node: "Send email", executionId: "123", message: "SMTP timeout" };
    expect(await recordAutomationError(deps(), { webhookId: "w1", ...input })).toBe("recorded");
    expect(await recordAutomationError(deps(), { webhookId: "w2", ...input })).toBe("duplicate");
    expect(automation.rows[0]).toMatchObject({ type: "automation_error", detail: "LendLoop reminders › Send email: SMTP timeout", loanId: null });
  });

  it("drops receipts older than 7 days", async () => {
    await receipts.record("old", NOW - 8 * 86_400_000);
    await receipts.record("new", NOW - 86_400_000);
    expect(await pruneWebhookReceipts(deps())).toBe(1);
    expect([...receipts.rows.keys()]).toEqual(["new"]);
  });
});
