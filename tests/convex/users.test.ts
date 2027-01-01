// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import * as adminModule from "../../convex/presentation/admin";
import * as usersModule from "../../convex/presentation/users";
import schema from "../../convex/schema";

const modules = import.meta.glob("../../convex/**/*.ts");

const ADA = { tokenIdentifier: "https://clerk.test|user_ada", subject: "user_ada", name: "Ada", email: "ada@example.com" };
const BOB = { tokenIdentifier: "https://clerk.test|user_bob", subject: "user_bob", name: "Bob", email: "bob@example.com" };

/** Asserts a call fails with a ConvexError carrying the given domain code. */
async function expectCode(call: Promise<unknown>, code: string) {
  try {
    await call;
  } catch (e) {
    expect((e as { data?: { code?: string } }).data?.code).toBe(code);
    return;
  }
  throw new Error(`expected ${code}, but the call succeeded`);
}

describe("users.store / users.me (identity builders)", () => {
  it("rejects anonymous callers with UNAUTHENTICATED", async () => {
    const t = convexTest(schema, modules);
    await expectCode(t.mutation(api.presentation.users.store, {}), "UNAUTHENTICATED");
    await expectCode(t.query(api.presentation.users.me, {}), "UNAUTHENTICATED");
  });

  it("creates exactly one row with role 'user' on repeated sign-ins", async () => {
    const t = convexTest(schema, modules);
    const ada = t.withIdentity(ADA);

    expect(await ada.query(api.presentation.users.me, {})).toBeNull();
    await ada.mutation(api.presentation.users.store, {});
    await ada.mutation(api.presentation.users.store, {});

    const rows = await t.run((ctx) => ctx.db.query("users").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ role: "user", trustedLender: false, email: "ada@example.com" });
    expect(await ada.query(api.presentation.users.me, {})).toMatchObject({ name: "Ada", role: "user" });
  });

  it("returns only the caller's own minimal profile (no email or token)", async () => {
    const t = convexTest(schema, modules);
    const ada = t.withIdentity(ADA);
    await ada.mutation(api.presentation.users.store, {});
    const me = await ada.query(api.presentation.users.me, {});
    expect(Object.keys(me!).sort()).toEqual(["id", "name", "role", "trustedLender"]);
  });
});

describe("admin builder (admin.setTrustedLender)", () => {
  async function setup() {
    const t = convexTest(schema, modules);
    const ada = t.withIdentity(ADA);
    const bob = t.withIdentity(BOB);
    const adaId = await ada.mutation(api.presentation.users.store, {});
    const bobId = await bob.mutation(api.presentation.users.store, {});
    return { t, ada, bob, adaId, bobId };
  }

  it("rejects anonymous callers", async () => {
    const { t, bobId } = await setup();
    await expectCode(t.mutation(api.presentation.admin.setTrustedLender, { userId: bobId, trusted: true }), "UNAUTHENTICATED");
  });

  it("rejects signed-in users whose row isn't synced yet", async () => {
    const { t, bobId } = await setup();
    const stranger = t.withIdentity({ tokenIdentifier: "https://clerk.test|user_new", subject: "user_new" });
    await expectCode(stranger.mutation(api.presentation.admin.setTrustedLender, { userId: bobId, trusted: true }), "USER_NOT_SYNCED");
  });

  it("rejects non-admins with FORBIDDEN, even calling the mutation directly", async () => {
    const { ada, bobId } = await setup();
    await expectCode(ada.mutation(api.presentation.admin.setTrustedLender, { userId: bobId, trusted: true }), "FORBIDDEN");
  });

  it("lets an admin promoted via the internal function set Trusted Lender", async () => {
    const { t, ada, bob, bobId } = await setup();
    await t.mutation(internal.presentation.users.promoteToAdmin, { email: "ADA@example.com" });

    await ada.mutation(api.presentation.admin.setTrustedLender, { userId: bobId, trusted: true });

    expect(await bob.query(api.presentation.users.me, {})).toMatchObject({ trustedLender: true, role: "user" });
  });

  it("can't self-promote: promoteToAdmin is registered as internal (not callable by clients)", () => {
    expect(usersModule.promoteToAdmin.isInternal).toBe(true);
    expect(adminModule.setTrustedLender.isPublic).toBe(true);
  });
});
