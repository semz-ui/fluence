// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import schema from "../../convex/schema";

const modules = import.meta.glob("../../convex/**/*.ts");
const today = new Date().toISOString().slice(0, 10);
const reviewer = { tokenIdentifier: "https://clerk.test|user_rev", subject: "user_rev", name: "Rev", email: "rev@example.com" };

describe("demo seed", () => {
  it("gives a reviewer every screen's data, including an overdue loan with its reminder history", async () => {
    const t = convexTest(schema, modules);
    const me = t.withIdentity(reviewer);
    await me.mutation(api.presentation.users.store, {});

    await t.mutation(internal.presentation.dev.seed, { email: "rev@example.com", makeAdmin: true });

    const incoming = await me.query(api.presentation.loans.listIncomingRequests, { today });
    expect(incoming.pending.map((l) => l.toolName)).toEqual(["Carpet cleaner"]);
    const overdue = incoming.approved.find((l) => l.status === "overdue")!;
    expect(overdue).toMatchObject({ toolName: "Sewing machine", daysOverdue: 6 });

    const timeline = await me.query(api.presentation.loans.activity, { loanId: overdue.id });
    expect(timeline.filter((e) => e.kind === "reminder_sent").map((e) => (e.kind === "reminder_sent" ? e.reminder : null))).toEqual([
      "due_tomorrow",
      "due_today",
      "overdue",
      "escalation",
    ]);

    const mine = await me.query(api.presentation.loans.listMine, { today });
    expect(mine.approved[0]).toMatchObject({ toolName: "Cordless drill", status: "approved" });
    expect(mine.pending).toHaveLength(1);
    expect(mine.history.map((l) => l.status).sort()).toEqual(["declined", "returned"]);

    expect((await me.query(api.presentation.users.me, {}))?.role).toBe("admin");
    expect((await me.query(api.presentation.admin.loans, { today })).length).toBe(9);
  });

  it("is safe to run again", async () => {
    const t = convexTest(schema, modules);
    await t.withIdentity(reviewer).mutation(api.presentation.users.store, {});
    await t.mutation(internal.presentation.dev.seed, { email: "rev@example.com" });
    expect(await t.mutation(internal.presentation.dev.seed, { email: "rev@example.com" })).toEqual(["Nothing to do: already seeded."]);
    const counts = await t.run(async (ctx) => ({
      tools: (await ctx.db.query("tools").collect()).length,
      loans: (await ctx.db.query("loans").collect()).length,
    }));
    expect(counts).toEqual({ tools: 9, loans: 9 });
  });

  it("explains what to do when the reviewer hasn't signed in yet", async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(internal.presentation.dev.seed, { email: "nobody@example.com" })).rejects.toThrow(/Sign in to the app once/);
  });
});
