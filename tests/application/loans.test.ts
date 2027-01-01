import { beforeEach, describe, expect, it } from "vitest";
import { cancelLoan } from "../../convex/application/loans/cancelLoan";
import { decideLoan } from "../../convex/application/loans/decideLoan";
import { markReturned } from "../../convex/application/loans/markReturned";
import { listBookedRanges, listIncoming, listMyRequests } from "../../convex/application/loans/queries";
import { requestLoan } from "../../convex/application/loans/requestLoan";
import { createTool } from "../../convex/application/tools/createTool";
import { deleteTool } from "../../convex/application/tools/deleteTool";
import { DomainError, type DomainErrorCode } from "../../convex/domain/errors";
import type { LoanId, ToolId } from "../../convex/domain/ids";
import type { Actor } from "../../convex/domain/user";
import { d, fixedClock } from "../fakes/fixedClock";
import { InMemoryLoanRepo, InMemoryToolRepo, RecordingPublisher } from "../fakes/inMemoryToolRepo";
import { InMemoryUserRepo } from "../fakes/inMemoryUserRepo";

async function expectCode(run: Promise<unknown>, code: DomainErrorCode, field?: string) {
  await expect(run).rejects.toSatisfy(
    (e) => e instanceof DomainError && e.code === code && (field === undefined || e.field === field),
  );
}

const clock = fixedClock("2026-06-05T10:00:00Z"); // today = 2026-06-05

let users: InMemoryUserRepo;
let tools: InMemoryToolRepo;
let loans: InMemoryLoanRepo;
let events: RecordingPublisher;
let alice: Actor; // lender
let bob: Actor; // borrower
let carol: Actor; // another borrower
let admin: Actor;
let drill: ToolId;

const deps = () => ({ users, tools, loans, events, clock });
const ask = (who: Actor, startDate: string, endDate: string, message?: string) =>
  requestLoan(deps(), who, { toolId: drill, startDate, endDate, message });

beforeEach(async () => {
  users = new InMemoryUserRepo();
  tools = new InMemoryToolRepo();
  loans = new InMemoryLoanRepo();
  events = new RecordingPublisher();
  alice = { id: await users.insert({ tokenIdentifier: "a", name: "Alice", email: "alice@example.com" }), role: "user" };
  bob = { id: await users.insert({ tokenIdentifier: "b", name: "Bob", email: "bob@example.com" }), role: "user" };
  carol = { id: await users.insert({ tokenIdentifier: "c", name: "Carol", email: null }), role: "user" };
  admin = { id: await users.insert({ tokenIdentifier: "d", name: "Ada", email: null }), role: "admin" };
  drill = await createTool(deps(), alice, { name: "Drill", category: "power_tools", condition: "good", description: "" });
});

describe("requestLoan", () => {
  it("creates a pending request and publishes loan.requested", async () => {
    const id = await ask(bob, "2026-06-06", "2026-06-08", "  For a shelf  ");
    expect(await loans.get(id)).toMatchObject({ status: "pending", borrowerId: bob.id, ownerId: alice.id, message: "For a shelf" });
    expect(events.events).toEqual([{ type: "loan.requested", loanId: id }]);
  });

  it("refuses borrowing your own tool", async () => {
    await expectCode(ask(alice, "2026-06-06", "2026-06-08"), "FORBIDDEN");
  });

  it("refuses a deleted tool as not found", async () => {
    await deleteTool(deps(), alice, drill);
    await expectCode(ask(bob, "2026-06-06", "2026-06-08"), "NOT_FOUND");
  });

  it("validates the date range with field errors", async () => {
    await expectCode(ask(bob, "2026-06-04", "2026-06-08"), "VALIDATION", "startDate");
    await expectCode(ask(bob, "2026-06-08", "2026-06-06"), "VALIDATION", "endDate");
    await expectCode(ask(bob, "2026-06-06", "2026-07-30"), "VALIDATION", "endDate");
  });

  it("refuses overlap with an approved loan, inclusive of the boundary day", async () => {
    loans.add({ toolId: drill, ownerId: alice.id, borrowerId: carol.id, startDate: d("2026-06-10"), endDate: d("2026-06-12"), status: "approved" });
    await expectCode(ask(bob, "2026-06-12", "2026-06-14"), "CONFLICT");
    await expect(ask(bob, "2026-06-13", "2026-06-14")).resolves.toBeDefined();
  });

  it("allows competing requests from different people, but not a duplicate from the same person", async () => {
    await ask(bob, "2026-06-06", "2026-06-08");
    await expect(ask(carol, "2026-06-07", "2026-06-09")).resolves.toBeDefined();
    await expectCode(ask(bob, "2026-06-08", "2026-06-09"), "CONFLICT");
  });

  it("limits the message length", async () => {
    await expectCode(ask(bob, "2026-06-06", "2026-06-08", "x".repeat(301)), "VALIDATION", "message");
  });
});

describe("decideLoan", () => {
  let req: LoanId;
  beforeEach(async () => {
    req = await ask(bob, "2026-06-06", "2026-06-08");
    events.events.length = 0;
  });

  it("owner approves; event published", async () => {
    await decideLoan(deps(), alice, { loanId: req, decision: "approved" });
    expect(loans.status(req)).toBe("approved");
    expect(events.types()).toEqual(["loan.approved"]);
  });

  it("owner declines", async () => {
    await decideLoan(deps(), alice, { loanId: req, decision: "declined" });
    expect(loans.status(req)).toBe("declined");
    expect(events.types()).toEqual(["loan.declined"]);
  });

  it("non-owners can't decide, not even the borrower or an admin", async () => {
    for (const who of [bob, carol, admin]) {
      await expectCode(decideLoan(deps(), who, { loanId: req, decision: "approved" }), "FORBIDDEN");
    }
    expect(loans.status(req)).toBe("pending");
  });

  it("rejects deciding twice", async () => {
    await decideLoan(deps(), alice, { loanId: req, decision: "declined" });
    await expectCode(decideLoan(deps(), alice, { loanId: req, decision: "approved" }), "INVALID_TRANSITION");
  });

  it("approving auto-declines overlapping pending requests, but not others", async () => {
    const overlapping = await ask(carol, "2026-06-08", "2026-06-09");
    const later = await ask(carol, "2026-06-20", "2026-06-21");
    events.events.length = 0;

    await decideLoan(deps(), alice, { loanId: req, decision: "approved" });

    expect(loans.status(overlapping)).toBe("declined");
    expect(loans.status(later)).toBe("pending");
    expect(events.events).toEqual([
      { type: "loan.approved", loanId: req },
      { type: "loan.declined", loanId: overlapping },
    ]);
  });

  it("never double-books: approving into an approved range is a conflict", async () => {
    loans.add({ toolId: drill, ownerId: alice.id, borrowerId: carol.id, startDate: d("2026-06-08"), endDate: d("2026-06-09"), status: "approved" });
    await expectCode(decideLoan(deps(), alice, { loanId: req, decision: "approved" }), "CONFLICT");
    expect(loans.status(req)).toBe("pending");
  });

  it("can't approve dates that have passed", async () => {
    const stale = loans.add({ toolId: drill, ownerId: alice.id, borrowerId: bob.id, startDate: d("2026-06-01"), endDate: d("2026-06-02"), status: "pending" });
    await expectCode(decideLoan(deps(), alice, { loanId: stale.id, decision: "approved" }), "CONFLICT");
    await decideLoan(deps(), alice, { loanId: stale.id, decision: "declined" });
    expect(loans.status(stale.id)).toBe("declined");
  });
});

describe("cancelLoan", () => {
  it("borrower cancels a pending request", async () => {
    const req = await ask(bob, "2026-06-06", "2026-06-08");
    await cancelLoan(deps(), bob, req);
    expect(loans.status(req)).toBe("cancelled");
    expect(events.types()).toContain("loan.cancelled");
  });

  it("only the borrower, and only while pending", async () => {
    const req = await ask(bob, "2026-06-06", "2026-06-08");
    await expectCode(cancelLoan(deps(), alice, req), "FORBIDDEN");
    await decideLoan(deps(), alice, { loanId: req, decision: "approved" });
    await expectCode(cancelLoan(deps(), bob, req), "INVALID_TRANSITION");
  });
});

describe("markReturned", () => {
  let loan: LoanId;
  beforeEach(async () => {
    loan = await ask(bob, "2026-06-06", "2026-06-08");
    await decideLoan(deps(), alice, { loanId: loan, decision: "approved" });
  });

  it("owner marks returned", async () => {
    await markReturned(deps(), alice, loan);
    expect(loans.status(loan)).toBe("returned");
    expect(events.types().at(-1)).toBe("loan.returned");
  });

  it("admin can resolve; borrower can't", async () => {
    await expectCode(markReturned(deps(), bob, loan), "FORBIDDEN");
    await markReturned(deps(), admin, loan);
    expect(loans.status(loan)).toBe("returned");
  });

  it("only from approved", async () => {
    await markReturned(deps(), alice, loan);
    await expectCode(markReturned(deps(), alice, loan), "INVALID_TRANSITION");
  });
});

describe("loan queries", () => {
  it("groups each side's loans and names the other person", async () => {
    const pending = await ask(bob, "2026-06-20", "2026-06-21");
    const active = await ask(bob, "2026-06-06", "2026-06-08");
    await decideLoan(deps(), alice, { loanId: active, decision: "approved" });
    const done = await ask(bob, "2026-06-25", "2026-06-26");
    await cancelLoan(deps(), bob, done);

    const mine = await listMyRequests(deps(), bob, d("2026-06-05"));
    expect(mine.pending.map((v) => v.loan.id)).toEqual([pending]);
    expect(mine.approved.map((v) => v.loan.id)).toEqual([active]);
    expect(mine.history.map((v) => v.loan.id)).toEqual([done]);
    expect(mine.approved[0].counterpart?.name).toBe("Alice");

    const incoming = await listIncoming(deps(), alice, d("2026-06-05"));
    expect(incoming.pending[0].counterpart?.name).toBe("Bob");
    expect((await listIncoming(deps(), carol, d("2026-06-05"))).pending).toEqual([]);
  });

  it("marks an approved loan overdue after its end date", async () => {
    const active = await ask(bob, "2026-06-06", "2026-06-08");
    await decideLoan(deps(), alice, { loanId: active, decision: "approved" });
    const later = await listMyRequests(deps(), bob, d("2026-06-10"));
    expect(later.approved[0].display).toBe("overdue");
  });

  it("booked ranges show only approved, current dates", async () => {
    loans.add({ toolId: drill, ownerId: alice.id, borrowerId: carol.id, startDate: d("2026-06-01"), endDate: d("2026-06-03"), status: "approved" });
    loans.add({ toolId: drill, ownerId: alice.id, borrowerId: carol.id, startDate: d("2026-06-10"), endDate: d("2026-06-12"), status: "approved" });
    await ask(bob, "2026-06-20", "2026-06-21");
    expect(await listBookedRanges(deps(), drill, d("2026-06-05"))).toEqual([{ start: "2026-06-10", end: "2026-06-12" }]);
  });
});
