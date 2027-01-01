import { beforeEach, describe, expect, it } from "vitest";
import { createTool } from "../../convex/application/tools/createTool";
import { deleteTool } from "../../convex/application/tools/deleteTool";
import { getToolForEdit, listBoard, listMyTools, listPublicBoard } from "../../convex/application/tools/queries";
import { updateTool } from "../../convex/application/tools/updateTool";
import { DomainError, type DomainErrorCode } from "../../convex/domain/errors";
import type { ToolId } from "../../convex/domain/ids";
import type { ToolInput } from "../../convex/domain/tool";
import type { Actor } from "../../convex/domain/user";
import { d, fixedClock } from "../fakes/fixedClock";
import { InMemoryLoanRepo, InMemoryToolRepo, RecordingPublisher } from "../fakes/inMemoryToolRepo";
import { InMemoryUserRepo } from "../fakes/inMemoryUserRepo";

const drill: ToolInput = { name: "Drill", category: "power_tools", condition: "good", description: "18V" };
const rake: ToolInput = { name: "Rake", category: "garden", condition: "fair", description: "" };
const today = d("2026-06-05");

async function expectCode(run: Promise<unknown>, code: DomainErrorCode) {
  await expect(run).rejects.toSatisfy((e) => e instanceof DomainError && e.code === code);
}

let users: InMemoryUserRepo;
let tools: InMemoryToolRepo;
let loans: InMemoryLoanRepo;
let events: RecordingPublisher;
let alice: Actor;
let bob: Actor;
let admin: Actor;
const clock = fixedClock("2026-06-05T10:00:00Z");

beforeEach(async () => {
  users = new InMemoryUserRepo();
  tools = new InMemoryToolRepo();
  loans = new InMemoryLoanRepo();
  events = new RecordingPublisher();
  alice = { id: await users.insert({ tokenIdentifier: "a", name: "Alice", email: null }), role: "user" };
  bob = { id: await users.insert({ tokenIdentifier: "b", name: "Bob", email: null }), role: "user" };
  admin = { id: await users.insert({ tokenIdentifier: "c", name: "Ada", email: null }), role: "admin" };
});

const deps = () => ({ users, tools, loans, events, clock });

describe("createTool", () => {
  it("lists the tool with the actor as owner, trimmed", async () => {
    const id = await createTool(deps(), alice, { ...drill, name: "  Drill  " });
    expect(await tools.get(id)).toMatchObject({ ownerId: alice.id, name: "Drill", isListed: true });
  });

  it("rejects invalid input with a field error", async () => {
    await expectCode(createTool(deps(), alice, { ...drill, name: "" }), "VALIDATION");
  });
});

describe("updateTool", () => {
  let toolId: ToolId;
  beforeEach(async () => {
    toolId = await createTool(deps(), alice, drill);
  });

  it("lets the owner edit", async () => {
    await updateTool(deps(), alice, toolId, { ...drill, condition: "worn" });
    expect((await tools.get(toolId))?.condition).toBe("worn");
  });

  it("forbids other users and admins (admins remove, they don't edit)", async () => {
    await expectCode(updateTool(deps(), bob, toolId, drill), "FORBIDDEN");
    await expectCode(updateTool(deps(), admin, toolId, drill), "FORBIDDEN");
    await expectCode(getToolForEdit(deps(), bob, toolId), "FORBIDDEN");
  });

  it("returns NOT_FOUND for a deleted tool", async () => {
    await deleteTool(deps(), alice, toolId);
    await expectCode(updateTool(deps(), alice, toolId, drill), "NOT_FOUND");
  });
});

describe("deleteTool", () => {
  let toolId: ToolId;
  beforeEach(async () => {
    toolId = await createTool(deps(), alice, drill);
  });

  it("soft-deletes for the owner: hidden everywhere, row kept", async () => {
    await deleteTool(deps(), alice, toolId);
    expect(await tools.get(toolId)).toBeNull();
    expect(await tools.listByOwner(alice.id)).toEqual([]);
    expect(await tools.listListed()).toEqual([]);
    expect(tools.rows.has(toolId)).toBe(true);
  });

  it("lets an admin remove any listing", async () => {
    await deleteTool(deps(), admin, toolId);
    expect(await tools.get(toolId)).toBeNull();
  });

  it("forbids other users", async () => {
    await expectCode(deleteTool(deps(), bob, toolId), "FORBIDDEN");
  });

  it("is blocked while an approved loan exists", async () => {
    loans.add({ toolId, ownerId: alice.id, borrowerId: bob.id, startDate: today, endDate: today, status: "approved" });
    await expectCode(deleteTool(deps(), alice, toolId), "CONFLICT");
    expect(await tools.get(toolId)).not.toBeNull();
  });

  it("declines pending requests in the same step, with an event each", async () => {
    const req = loans.add({ toolId, ownerId: alice.id, borrowerId: bob.id, startDate: today, endDate: today, status: "pending" });
    await deleteTool(deps(), alice, toolId);
    expect(loans.status(req.id)).toBe("declined");
    expect(events.events).toEqual([{ type: "loan.declined", loanId: req.id }]);
  });
});

describe("board queries", () => {
  it("public board shows only available tools", async () => {
    const drillId = await createTool(deps(), alice, drill);
    await createTool(deps(), alice, rake);
    loans.add({ toolId: drillId, ownerId: alice.id, borrowerId: bob.id, startDate: d("2026-06-01"), endDate: d("2026-06-10"), status: "approved" });

    expect((await listPublicBoard(deps(), today)).map((t) => t.name)).toEqual(["Rake"]);
  });

  it("signed-in board shows all listed tools, available first, with trust and category filter", async () => {
    const drillId = await createTool(deps(), alice, drill);
    await createTool(deps(), bob, rake);
    await users.setTrustedLender(alice.id, true);
    loans.add({ toolId: drillId, ownerId: alice.id, borrowerId: bob.id, startDate: d("2026-06-01"), endDate: d("2026-06-10"), status: "approved" });

    const board = await listBoard(deps(), today);
    expect(board.map((e) => [e.tool.name, e.available, e.ownerTrusted])).toEqual([
      ["Rake", true, false],
      ["Drill", false, true],
    ]);
    expect((await listBoard(deps(), today, "garden")).map((e) => e.tool.name)).toEqual(["Rake"]);
  });

  it("'my tools' lists only the actor's own, non-deleted tools", async () => {
    await createTool(deps(), alice, drill);
    const gone = await createTool(deps(), alice, rake);
    await createTool(deps(), bob, { ...rake, name: "Hoe" });
    await deleteTool(deps(), alice, gone);

    expect((await listMyTools(deps(), alice, today)).map((e) => e.tool.name)).toEqual(["Drill"]);
  });
});
