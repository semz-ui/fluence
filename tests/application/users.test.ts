import { describe, expect, it } from "vitest";
import { promoteToAdmin } from "../../convex/application/users/promoteToAdmin";
import { syncUser } from "../../convex/application/users/syncUser";
import { DomainError } from "../../convex/domain/errors";
import { InMemoryUserRepo } from "../fakes/inMemoryUserRepo";

describe("syncUser", () => {
  it("creates exactly one row with role 'user', however often it runs", async () => {
    const users = new InMemoryUserRepo();
    const identity = { tokenIdentifier: "clerk|abc", name: "Ada", email: "Ada@Example.com" };

    const first = await syncUser({ users }, identity);
    const second = await syncUser({ users }, identity);

    expect(second).toBe(first);
    expect(users.rows.size).toBe(1);
    expect(users.rows.get(first)).toMatchObject({ role: "user", trustedLender: false, email: "ada@example.com" });
  });

  it("refreshes name and email but never role or trust", async () => {
    const users = new InMemoryUserRepo();
    const id = await syncUser({ users }, { tokenIdentifier: "clerk|abc", name: "Ada" });
    await users.setRole(id, "admin");
    await users.setTrustedLender(id, true);

    await syncUser({ users }, { tokenIdentifier: "clerk|abc", name: "Ada L.", email: "ada@example.com" });

    expect(users.rows.get(id)).toMatchObject({ name: "Ada L.", email: "ada@example.com", role: "admin", trustedLender: true });
  });

  it("falls back to a neutral name when Clerk provides none", async () => {
    const users = new InMemoryUserRepo();
    const id = await syncUser({ users }, { tokenIdentifier: "clerk|xyz" });
    expect(users.rows.get(id)?.name).toBe("Neighbor");
  });
});

describe("promoteToAdmin", () => {
  it("promotes an existing user found by email (case-insensitive)", async () => {
    const users = new InMemoryUserRepo();
    const id = await syncUser({ users }, { tokenIdentifier: "clerk|abc", email: "ada@example.com" });

    await promoteToAdmin({ users }, "  ADA@example.com ");

    expect(users.rows.get(id)?.role).toBe("admin");
  });

  it("fails with NOT_FOUND for someone who never signed in", async () => {
    const users = new InMemoryUserRepo();
    await expect(promoteToAdmin({ users }, "nobody@example.com")).rejects.toSatisfy(
      (e) => e instanceof DomainError && e.code === "NOT_FOUND",
    );
  });
});
