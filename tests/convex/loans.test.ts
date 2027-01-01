// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import schema from "../../convex/schema";

const modules = import.meta.glob("../../convex/**/*.ts");

/** Mutations read the real clock, so dates here are relative to today (UTC). */
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const today = day(0);

const identity = (name: string) => ({
  tokenIdentifier: `https://clerk.test|user_${name}`,
  subject: `user_${name}`,
  name,
  email: `${name}@example.com`,
});

async function expectCode(call: Promise<unknown>, code: string) {
  try {
    await call;
  } catch (e) {
    expect((e as { data?: { code?: string } }).data?.code).toBe(code);
    return;
  }
  throw new Error(`expected ${code}, but the call succeeded`);
}

async function setup() {
  const t = convexTest(schema, modules);
  const alice = t.withIdentity(identity("alice"));
  const bob = t.withIdentity(identity("bob"));
  const carol = t.withIdentity(identity("carol"));
  for (const who of [alice, bob, carol]) await who.mutation(api.presentation.users.store, {});
  const toolId = await alice.mutation(api.presentation.tools.create, {
    name: "Drill",
    category: "power_tools",
    condition: "good",
    description: "",
  });
  return { t, alice, bob, carol, toolId };
}

describe("loan lifecycle through the real functions", () => {
  it("request → approve → returned, with live lists on both sides", async () => {
    const { alice, bob, toolId } = await setup();
    const loanId = await bob.mutation(api.presentation.loans.request, { toolId, startDate: today, endDate: day(2) });

    expect(await alice.query(api.presentation.loans.incomingPendingCount, {})).toBe(1);
    const incoming = await alice.query(api.presentation.loans.listIncomingRequests, { today });
    expect(incoming.pending).toHaveLength(1);
    expect(incoming.pending[0].counterpart).toEqual({ name: "bob", email: null }); // no contact before approval

    await alice.mutation(api.presentation.loans.decide, { loanId, decision: "approved" });

    const mine = await bob.query(api.presentation.loans.listMine, { today });
    expect(mine.approved[0]).toMatchObject({ toolName: "Drill", status: "approved" });
    expect(mine.approved[0].counterpart).toEqual({ name: "alice", email: "alice@example.com" }); // shared while approved

    // The tool is now on loan for everyone.
    const board = await bob.query(api.presentation.tools.listAll, { today });
    expect(board[0].available).toBe(false);

    await alice.mutation(api.presentation.loans.markAsReturned, { loanId });
    const after = await bob.query(api.presentation.loans.listMine, { today });
    expect(after.history[0]).toMatchObject({ status: "returned", counterpart: { name: "alice", email: null } });
    expect((await bob.query(api.presentation.tools.listAll, { today }))[0].available).toBe(true);
  });

  it("writes one outbox row per state change, in the same transaction", async () => {
    const { t, alice, bob, toolId } = await setup();
    const loanId = await bob.mutation(api.presentation.loans.request, { toolId, startDate: today, endDate: today });
    await alice.mutation(api.presentation.loans.decide, { loanId, decision: "declined" });
    const rows = await t.run((ctx) => ctx.db.query("outbox").collect());
    expect(rows.map((r) => [r.type, r.status, r.loanId])).toEqual([
      ["loan.requested", "pending", loanId],
      ["loan.declined", "pending", loanId],
    ]);
    expect(new Set(rows.map((r) => r.eventId)).size).toBe(2);
  });

  it("a failed rule writes nothing (no loan, no outbox row)", async () => {
    const { t, alice, toolId } = await setup();
    await expectCode(alice.mutation(api.presentation.loans.request, { toolId, startDate: today, endDate: today }), "FORBIDDEN");
    const counts = await t.run(async (ctx) => [
      (await ctx.db.query("loans").collect()).length,
      (await ctx.db.query("outbox").collect()).length,
    ]);
    expect(counts).toEqual([0, 0]);
  });

  it("RBAC is enforced on the server", async () => {
    const { bob, carol, toolId } = await setup();
    const loanId = await bob.mutation(api.presentation.loans.request, { toolId, startDate: today, endDate: day(1) });
    await expectCode(bob.mutation(api.presentation.loans.decide, { loanId, decision: "approved" }), "FORBIDDEN");
    await expectCode(carol.mutation(api.presentation.loans.decide, { loanId, decision: "approved" }), "FORBIDDEN");
    await expectCode(carol.mutation(api.presentation.loans.cancel, { loanId }), "FORBIDDEN");
    await expectCode(bob.mutation(api.presentation.loans.markAsReturned, { loanId }), "FORBIDDEN");
  });

  it("approving declines overlapping requests and blocks double-booking", async () => {
    const { alice, bob, carol, toolId } = await setup();
    const first = await bob.mutation(api.presentation.loans.request, { toolId, startDate: day(1), endDate: day(3) });
    const second = await carol.mutation(api.presentation.loans.request, { toolId, startDate: day(2), endDate: day(4) });
    await alice.mutation(api.presentation.loans.decide, { loanId: first, decision: "approved" });

    const carolView = await carol.query(api.presentation.loans.listMine, { today });
    expect(carolView.history.map((r) => [r.id, r.status])).toEqual([[second, "declined"]]);
    await expectCode(
      carol.mutation(api.presentation.loans.request, { toolId, startDate: day(3), endDate: day(5) }),
      "CONFLICT",
    );
    expect(await carol.query(api.presentation.loans.bookedDates, { toolId, today })).toEqual([
      { start: day(1), end: day(3) },
    ]);
  });

  it("illegal transitions are rejected", async () => {
    const { alice, bob, toolId } = await setup();
    const loanId = await bob.mutation(api.presentation.loans.request, { toolId, startDate: today, endDate: today });
    await expectCode(alice.mutation(api.presentation.loans.markAsReturned, { loanId }), "INVALID_TRANSITION");
    await bob.mutation(api.presentation.loans.cancel, { loanId });
    await expectCode(alice.mutation(api.presentation.loans.decide, { loanId, decision: "approved" }), "INVALID_TRANSITION");
  });

  it("deleting a tool declines its pending requests; history still names the tool", async () => {
    const { alice, bob, toolId } = await setup();
    await bob.mutation(api.presentation.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await alice.mutation(api.presentation.tools.remove, { toolId });
    const mine = await bob.query(api.presentation.loans.listMine, { today });
    expect(mine.pending).toEqual([]);
    expect(mine.history[0]).toMatchObject({ status: "declined", toolName: "Drill", toolDeleted: true });
  });
});
