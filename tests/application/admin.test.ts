import { beforeEach, describe, expect, it } from "vitest";
import { adminListFailedDeliveries, adminListLoans, adminListTools, adminListUsers } from "../../convex/application/admin/queries";
import { removeToolAsAdmin } from "../../convex/application/admin/removeToolAsAdmin";
import { retryDelivery } from "../../convex/application/admin/retryDelivery";
import { createTool } from "../../convex/application/tools/createTool";
import { DomainError, type DomainErrorCode } from "../../convex/domain/errors";
import type { LoanId, ToolId } from "../../convex/domain/ids";
import type { Actor } from "../../convex/domain/user";
import { d, fixedClock } from "../fakes/fixedClock";
import { InMemoryOutbox, RecordingScheduler } from "../fakes/inMemoryDelivery";
import { InMemoryLoanRepo, InMemoryToolRepo, RecordingPublisher } from "../fakes/inMemoryToolRepo";
import { InMemoryUserRepo } from "../fakes/inMemoryUserRepo";

async function expectCode(run: Promise<unknown>, code: DomainErrorCode) {
  await expect(run).rejects.toSatisfy((e) => e instanceof DomainError && e.code === code);
}

const clock = fixedClock("2026-06-05T10:00:00Z");
const today = d("2026-06-05");
let users: InMemoryUserRepo;
let tools: InMemoryToolRepo;
let loans: InMemoryLoanRepo;
let outbox: InMemoryOutbox;
let scheduler: RecordingScheduler;
let alice: Actor;
let bob: Actor;
let admin: Actor;
let drill: ToolId;

const deps = () => ({ users, tools, loans, outbox, scheduler, events: new RecordingPublisher(), clock });

beforeEach(async () => {
  users = new InMemoryUserRepo();
  tools = new InMemoryToolRepo();
  loans = new InMemoryLoanRepo();
  outbox = new InMemoryOutbox();
  scheduler = new RecordingScheduler();
  alice = { id: await users.insert({ tokenIdentifier: "a", name: "Alice", email: null }), role: "user" };
  bob = { id: await users.insert({ tokenIdentifier: "b", name: "Bob", email: null }), role: "user" };
  admin = { id: await users.insert({ tokenIdentifier: "c", name: "Ada", email: null }), role: "admin" };
  drill = await createTool(deps(), alice, { name: "Drill", category: "power_tools", condition: "good", description: "" });
  loans.add({ toolId: drill, ownerId: alice.id, borrowerId: bob.id, startDate: d("2026-06-01"), endDate: d("2026-06-03"), status: "approved", createdAt: 2 });
  loans.add({ toolId: drill, ownerId: alice.id, borrowerId: bob.id, startDate: d("2026-06-10"), endDate: d("2026-06-11"), status: "pending", createdAt: 3 });
  outbox.seed({ id: "o1", loanId: "loan_2" as LoanId, attempts: 8, lastStatus: 500, lastError: "Bad gateway", status: "failed" });
  outbox.seed({ id: "o2", loanId: "loan_1" as LoanId, type: "loan.approved", attempts: 1, lastStatus: 200, status: "delivered" });
});

describe("every admin use case refuses non-admins (domain check, not just the builder)", () => {
  it.each([
    ["adminListTools", () => adminListTools(deps(), bob, today)],
    ["adminListLoans", () => adminListLoans(deps(), bob, today)],
    ["adminListUsers", () => adminListUsers(deps(), bob)],
    ["adminListFailedDeliveries", () => adminListFailedDeliveries(deps(), bob)],
    ["removeToolAsAdmin (even on your own tool)", () => removeToolAsAdmin(deps(), alice, drill)],
    ["retryDelivery", () => retryDelivery(deps(), bob, "o1")],
  ])("%s", async (_name, run) => {
    await expectCode(run(), "FORBIDDEN");
  });
});

describe("admin views", () => {
  it("lists every tool with its owner's name", async () => {
    const list = await adminListTools(deps(), admin, today);
    expect(list.map((e) => [e.tool.name, e.ownerName, e.available])).toEqual([["Drill", "Alice", false]]);
  });

  it("lists all loans, newest first, with both names, and filters by status or overdue", async () => {
    const all = await adminListLoans(deps(), admin, today);
    expect(all.map((e) => [e.display, e.ownerName, e.borrowerName])).toEqual([
      ["pending", "Alice", "Bob"],
      ["overdue", "Alice", "Bob"],
    ]);
    expect((await adminListLoans(deps(), admin, today, "overdue")).map((e) => e.display)).toEqual(["overdue"]);
    expect((await adminListLoans(deps(), admin, today, "pending")).length).toBe(1);
    expect(await adminListLoans(deps(), admin, today, "returned")).toEqual([]);
  });

  it("lists users and failed deliveries only", async () => {
    expect((await adminListUsers(deps(), admin)).map((u) => u.name)).toEqual(["Ada", "Alice", "Bob"]);
    expect((await adminListFailedDeliveries(deps(), admin)).map((d) => d.id)).toEqual(["o1"]);
  });
});

describe("admin actions", () => {
  it("removing a listing follows the normal delete rules", async () => {
    await expectCode(removeToolAsAdmin(deps(), admin, drill), "CONFLICT"); // lent out
    loans.rows = loans.rows.filter((l) => l.status !== "approved");
    await removeToolAsAdmin(deps(), admin, drill);
    expect(await tools.get(drill)).toBeNull();
    expect(loans.rows.every((l) => l.status === "declined")).toBe(true);
  });

  it("retry re-queues a failed delivery with a fresh budget, and only failed ones", async () => {
    await retryDelivery(deps(), admin, "o1");
    expect(outbox.rows.get("o1")).toMatchObject({ status: "pending", attempts: 0, nextAttemptAt: clock.now(), lastError: null });
    expect(scheduler.calls).toEqual([{ id: "o1", at: "now" }]);
    await expectCode(retryDelivery(deps(), admin, "o2"), "CONFLICT");
    await expectCode(retryDelivery(deps(), admin, "nope"), "NOT_FOUND");
  });
});
