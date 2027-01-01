// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import schema from "../../convex/schema";

const modules = import.meta.glob("../../convex/**/*.ts");

const identity = (name: string) => ({
  tokenIdentifier: `https://clerk.test|user_${name}`,
  subject: `user_${name}`,
  name,
  email: `${name}@example.com`,
});
const drill = { name: "Drill", category: "power_tools" as const, condition: "good" as const, description: "18V" };
const today = "2026-06-05";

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
  const aliceId = await alice.mutation(api.presentation.users.store, {});
  const bobId = await bob.mutation(api.presentation.users.store, {});
  const toolId = await alice.mutation(api.presentation.tools.create, drill);
  return { t, alice, bob, aliceId, bobId, toolId };
}

describe("tools.listPublic (anonymous)", () => {
  it("returns only name and category: no ids, owners or descriptions", async () => {
    const { t } = await setup();
    const tools = await t.query(api.presentation.tools.listPublic, { today });
    expect(tools).toEqual([{ name: "Drill", category: "power_tools" }]);
  });

  it("hides tools that are out on loan", async () => {
    const { t, toolId, aliceId, bobId } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("loans", {
        toolId, ownerId: aliceId, borrowerId: bobId,
        startDate: "2026-06-01", endDate: "2026-06-10", status: "approved", createdAt: 0,
      }),
    );
    expect(await t.query(api.presentation.tools.listPublic, { today })).toEqual([]);
  });

  it("rejects a malformed `today` with VALIDATION", async () => {
    const { t } = await setup();
    await expectCode(t.query(api.presentation.tools.listPublic, { today: "06/05/2026" }), "VALIDATION");
  });
});

describe("signed-in tool functions", () => {
  it("require sign-in", async () => {
    const { t, toolId } = await setup();
    await expectCode(t.query(api.presentation.tools.listAll, { today }), "UNAUTHENTICATED");
    await expectCode(t.mutation(api.presentation.tools.create, drill), "UNAUTHENTICATED");
    await expectCode(t.mutation(api.presentation.tools.remove, { toolId }), "UNAUTHENTICATED");
  });

  it("listAll marks the caller's own tools and never exposes the owner", async () => {
    const { alice, bob } = await setup();
    const [forAlice] = await alice.query(api.presentation.tools.listAll, { today });
    const [forBob] = await bob.query(api.presentation.tools.listAll, { today });
    expect(forAlice).toMatchObject({ isMine: true, available: true, lenderTrusted: false });
    expect(forBob).toMatchObject({ isMine: false });
    expect(Object.keys(forBob).sort()).toEqual(
      ["available", "category", "condition", "description", "id", "isMine", "lenderTrusted", "name"],
    );
  });

  it("user B can't update, delete or load user A's tool for editing (calling mutations directly)", async () => {
    const { bob, toolId } = await setup();
    await expectCode(bob.mutation(api.presentation.tools.update, { toolId, ...drill, name: "Mine now" }), "FORBIDDEN");
    await expectCode(bob.mutation(api.presentation.tools.remove, { toolId }), "FORBIDDEN");
    await expectCode(bob.query(api.presentation.tools.getForEdit, { toolId }), "FORBIDDEN");
  });

  it("owner can edit and delete; deleted tools disappear but the row stays", async () => {
    const { t, alice, toolId } = await setup();
    await alice.mutation(api.presentation.tools.update, { toolId, ...drill, condition: "worn" });
    expect(await alice.query(api.presentation.tools.getForEdit, { toolId })).toMatchObject({ condition: "worn" });

    await alice.mutation(api.presentation.tools.remove, { toolId });
    expect(await alice.query(api.presentation.tools.listMine, { today })).toEqual([]);
    expect(await t.query(api.presentation.tools.listPublic, { today })).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get("tools", toolId))).toMatchObject({ isListed: false });
  });

  it("returns field-level VALIDATION errors for the form", async () => {
    const { alice } = await setup();
    try {
      await alice.mutation(api.presentation.tools.create, { ...drill, name: "  " });
      expect.unreachable();
    } catch (e) {
      expect((e as { data: unknown }).data).toMatchObject({ code: "VALIDATION", field: "name" });
    }
  });
});
