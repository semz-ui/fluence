// @vitest-environment edge-runtime
/**
 * The RBAC matrix (PLAN.md §5), run against the real functions.
 *
 * The table below must list EVERY public function in convex/presentation.
 * A test fails if a function is added without a row, so new endpoints can't
 * ship without stating who may call them.
 */
import { convexTest } from "convex-test";
import { anyApi, type FunctionReference } from "convex/server";
import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import schema from "../../convex/schema";

const modules = import.meta.glob("../../convex/**/*.ts");
const presentation = import.meta.glob("../../convex/presentation/*.ts", { eager: true }) as Record<
  string,
  Record<string, { isPublic?: boolean; isQuery?: boolean; isMutation?: boolean; isAction?: boolean }>
>;

const today = new Date().toISOString().slice(0, 10);
const identity = (name: string) => ({
  tokenIdentifier: `https://clerk.test|user_${name}`,
  subject: `user_${name}`,
  name,
  email: `${name}@example.com`,
});

async function codeOf(call: Promise<unknown>): Promise<string> {
  try {
    await call;
    return "OK";
  } catch (e) {
    return (e as { data?: { code?: string } }).data?.code ?? `UNEXPECTED: ${String(e)}`;
  }
}

type Seed = Awaited<ReturnType<typeof seed>>;
type Level = "public" | "identity" | "authed" | "admin";

/** Who may call each function, and valid arguments for it. */
const MATRIX: Record<string, { level: Level; args: (s: Seed) => Record<string, unknown> }> = {
  "tools:listPublic": { level: "public", args: () => ({ today }) },
  "users:store": { level: "identity", args: () => ({}) },
  "users:me": { level: "identity", args: () => ({}) },
  "tools:listAll": { level: "authed", args: () => ({ today }) },
  "tools:listMine": { level: "authed", args: () => ({ today }) },
  "tools:getForEdit": { level: "authed", args: (s) => ({ toolId: s.toolId }) },
  "tools:create": { level: "authed", args: () => ({ name: "Saw", category: "hand_tools", condition: "good", description: "" }) },
  "tools:update": { level: "authed", args: (s) => ({ toolId: s.toolId, name: "Drill", category: "power_tools", condition: "good", description: "" }) },
  "tools:remove": { level: "authed", args: (s) => ({ toolId: s.toolId }) },
  "loans:listMine": { level: "authed", args: () => ({ today }) },
  "loans:listIncomingRequests": { level: "authed", args: () => ({ today }) },
  "loans:incomingPendingCount": { level: "authed", args: () => ({}) },
  "loans:activity": { level: "authed", args: (s) => ({ loanId: s.loanId }) },
  "loans:bookedDates": { level: "authed", args: (s) => ({ toolId: s.toolId, today }) },
  "loans:request": { level: "authed", args: (s) => ({ toolId: s.toolId, startDate: today, endDate: today }) },
  "loans:decide": { level: "authed", args: (s) => ({ loanId: s.loanId, decision: "approved" }) },
  "loans:cancel": { level: "authed", args: (s) => ({ loanId: s.loanId }) },
  "loans:markAsReturned": { level: "authed", args: (s) => ({ loanId: s.loanId }) },
  "admin:tools": { level: "admin", args: () => ({ today }) },
  "admin:loans": { level: "admin", args: () => ({ today }) },
  "admin:users": { level: "admin", args: () => ({}) },
  "admin:failedDeliveries": { level: "admin", args: () => ({}) },
  "admin:removeTool": { level: "admin", args: (s) => ({ toolId: s.toolId }) },
  "admin:setTrustedLender": { level: "admin", args: (s) => ({ userId: s.aliceId, trusted: true }) },
  "admin:retryFailedDelivery": { level: "admin", args: (s) => ({ deliveryId: s.failedId }) },
};

function ref<T extends "query" | "mutation">(name: string): FunctionReference<T> {
  const [mod, fn] = name.split(":");
  return anyApi.presentation[mod][fn] as FunctionReference<T>;
}
function isQuery(name: string) {
  const [mod, fn] = name.split(":");
  return presentation[`../../convex/presentation/${mod}.ts`][fn].isQuery === true;
}

async function seed() {
  const t = convexTest(schema, modules);
  const alice = t.withIdentity(identity("alice")); // owner
  const bob = t.withIdentity(identity("bob")); // borrower
  const carol = t.withIdentity(identity("carol")); // bystander
  const ada = t.withIdentity(identity("ada")); // admin
  const stranger = t.withIdentity(identity("stranger")); // signed in, never synced
  const aliceId = await alice.mutation(api.presentation.users.store, {});
  for (const who of [bob, carol, ada]) await who.mutation(api.presentation.users.store, {});
  await t.run(async (ctx) => {
    const row = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", "ada@example.com")).first();
    await ctx.db.patch("users", row!._id, { role: "admin" });
  });
  const toolId = await alice.mutation(api.presentation.tools.create, { name: "Drill", category: "power_tools", condition: "good", description: "" });
  const loanId = await bob.mutation(api.presentation.loans.request, { toolId, startDate: today, endDate: today });
  const failedId = await t.run((ctx) =>
    ctx.db.insert("outbox", { eventId: "e", type: "loan.requested", loanId, schemaVersion: 1, status: "failed", attempts: 8, nextAttemptAt: 0, createdAt: 0 }),
  );
  return { t, alice, bob, carol, ada, stranger, aliceId, toolId, loanId, failedId };
}

type Caller = Pick<Seed["t"], "query" | "mutation">;
function call(who: Caller, name: string, s: Seed) {
  const args = MATRIX[name].args(s);
  return isQuery(name) ? who.query(ref<"query">(name), args) : who.mutation(ref<"mutation">(name), args);
}

describe("the matrix covers every public function", () => {
  it("lists exactly the exported public functions", () => {
    const exported = Object.entries(presentation)
      .filter(([path]) => !path.endsWith("/_builders.ts"))
      .flatMap(([path, mod]) => {
        const name = path.split("/").pop()!.replace(/\.ts$/, "");
        return Object.entries(mod)
          .filter(([, fn]) => fn != null && (fn as { isPublic?: boolean }).isPublic === true)
          .map(([fn]) => `${name}:${fn}`);
      });
    expect(exported.sort()).toEqual(Object.keys(MATRIX).sort());
  });

  it("only tools.listPublic is public", () => {
    expect(Object.entries(MATRIX).filter(([, r]) => r.level === "public").map(([n]) => n)).toEqual(["tools:listPublic"]);
  });
});

describe("anonymous visitors", () => {
  it.each(Object.keys(MATRIX).filter((n) => MATRIX[n].level !== "public"))("%s → UNAUTHENTICATED", async (name) => {
    const s = await seed();
    expect(await codeOf(call(s.t, name, s))).toBe("UNAUTHENTICATED");
  });

  it("tools:listPublic → allowed", async () => {
    const s = await seed();
    expect(await codeOf(call(s.t, "tools:listPublic", s))).toBe("OK");
  });
});

describe("signed in, but no user row yet", () => {
  it.each(Object.keys(MATRIX).filter((n) => ["authed", "admin"].includes(MATRIX[n].level)))("%s → USER_NOT_SYNCED", async (name) => {
    const s = await seed();
    expect(await codeOf(call(s.stranger, name, s))).toBe("USER_NOT_SYNCED");
  });
});

describe("regular users can't call admin functions", () => {
  it.each(Object.keys(MATRIX).filter((n) => MATRIX[n].level === "admin"))("%s → FORBIDDEN, even for the tool's owner", async (name) => {
    const s = await seed();
    expect(await codeOf(call(s.alice, name, s))).toBe("FORBIDDEN");
    expect(await codeOf(call(s.carol, name, s))).toBe("FORBIDDEN");
  });
});

describe("users can't touch other people's tools or loans", () => {
  it.each([
    ["carol", "tools:getForEdit"],
    ["carol", "tools:update"],
    ["carol", "tools:remove"],
    ["bob", "loans:decide"], // the borrower can't approve their own request
    ["carol", "loans:decide"],
    ["carol", "loans:cancel"],
    ["carol", "loans:activity"], // a bystander can't read someone else's loan history
    ["alice", "loans:cancel"], // the owner declines; only the borrower cancels
    ["admin", "loans:decide"], // admins moderate; they don't decide for owners
  ] as const)("%s → %s is FORBIDDEN", async (who, name) => {
    const s = await seed();
    const actor = who === "admin" ? s.ada : s[who];
    expect(await codeOf(call(actor, name, s))).toBe("FORBIDDEN");
  });

  it("borrowing your own tool is FORBIDDEN", async () => {
    const s = await seed();
    expect(await codeOf(call(s.alice, "loans:request", s))).toBe("FORBIDDEN");
  });
});

describe("admins", () => {
  it.each(Object.keys(MATRIX).filter((n) => MATRIX[n].level === "admin" && n !== "admin:removeTool"))("%s → allowed", async (name) => {
    const s = await seed();
    expect(await codeOf(call(s.ada, name, s))).toBe("OK");
  });

  it("can remove any listing (and pending requests on it are declined)", async () => {
    const s = await seed();
    expect(await codeOf(call(s.ada, "admin:removeTool", s))).toBe("OK");
    expect(await s.t.query(api.presentation.tools.listPublic, { today })).toEqual([]);
    const bobs = await s.bob.query(api.presentation.loans.listMine, { today });
    expect(bobs.history[0].status).toBe("declined");
  });

  it("see every loan, with names but no contact details", async () => {
    const s = await seed();
    const loans = await s.ada.query(api.presentation.admin.loans, { today });
    expect(loans).toHaveLength(1);
    expect(loans[0]).toMatchObject({ ownerName: "alice", borrowerName: "bob", status: "pending" });
    expect(JSON.stringify(loans)).not.toContain("@example.com");
  });

  it("can read any loan's activity, both parties can, a bystander can't", async () => {
    const s = await seed();
    for (const who of [s.ada, s.alice, s.bob]) expect(await codeOf(call(who, "loans:activity", s))).toBe("OK");
    expect(await codeOf(call(s.carol, "loans:activity", s))).toBe("FORBIDDEN");
  });

  it("can mark a Trusted Lender, which borrowers then see", async () => {
    const s = await seed();
    await s.ada.mutation(api.presentation.admin.setTrustedLender, { userId: s.aliceId, trusted: true });
    const board = await s.bob.query(api.presentation.tools.listAll, { today });
    expect(board[0].lenderTrusted).toBe(true);
  });
});
