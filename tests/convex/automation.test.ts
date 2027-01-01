// @vitest-environment edge-runtime
/**
 * Phase 5 end to end, through the real functions, router and scheduler:
 * outbox delivery to a stubbed n8n, and the signed n8n → Convex endpoints.
 */
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import { MAX_ATTEMPTS } from "../../convex/application/delivery/retryPolicy";
import { signWebhook, verifyWebhook } from "../../convex/infrastructure/crypto/webhookSignature";
import schema from "../../convex/schema";

const modules = import.meta.glob("../../convex/**/*.ts");

const OUT_SECRET = "whsec_" + btoa("o".repeat(32)); // Convex → n8n
const IN_SECRET = "whsec_" + btoa("i".repeat(32)); // n8n → Convex
const OLD_IN_SECRET = "whsec_" + btoa("p".repeat(32));

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const identity = (name: string) => ({ tokenIdentifier: `https://clerk.test|${name}`, subject: name, name, email: `${name}@example.com` });

async function setup() {
  const t = convexTest(schema, modules);
  const alice = t.withIdentity(identity("alice"));
  const bob = t.withIdentity(identity("bob"));
  await alice.mutation(api.presentation.users.store, {});
  await bob.mutation(api.presentation.users.store, {});
  const toolId = await alice.mutation(api.presentation.tools.create, { name: "Drill", category: "power_tools", condition: "good", description: "" });
  return { t, alice, bob, toolId };
}

const outbox = (t: Awaited<ReturnType<typeof setup>>["t"]) => t.run((ctx) => ctx.db.query("outbox").take(50));
const activity = (t: Awaited<ReturnType<typeof setup>>["t"]) => t.run((ctx) => ctx.db.query("automationEvents").take(50));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("outbox delivery to n8n", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.stubEnv("N8N_WEBHOOK_URL", "https://n8n.test/webhook/lendloop-events");
    vi.stubEnv("N8N_INBOUND_SECRET", OUT_SECRET);
  });

  it("delivers a signed, minimal payload; outbox → delivered; activity recorded", async () => {
    const fetchMock = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { t, bob, toolId } = await setup();

    await bob.mutation(api.presentation.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://n8n.test/webhook/lendloop-events");
    const headers = init.headers as Record<string, string>;
    const body = init.body as string;
    const verified = await verifyWebhook({
      secrets: [OUT_SECRET],
      headers: { id: headers["webhook-id"], timestamp: headers["webhook-timestamp"], signature: headers["webhook-signature"] },
      body,
      nowSeconds: Date.now() / 1000,
    });
    expect(verified.ok).toBe(true);
    expect(JSON.parse(body)).toMatchObject({ v: 1, type: "loan.requested", recipientEmail: "alice@example.com", toolName: "Drill" });
    expect(body).not.toContain("bob@example.com");

    const [row] = await outbox(t);
    expect(row).toMatchObject({ status: "delivered", attempts: 1, eventId: headers["webhook-id"] });
    expect((await activity(t)).map((a) => a.type)).toEqual(["notification_sent"]);
  });

  it("5xx is retried with backoff, re-signed each time, then dead-lettered", async () => {
    const fetchMock = vi.fn(async () => new Response("down", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    const { t, bob, toolId } = await setup();

    await bob.mutation(api.presentation.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    const stamps = fetchMock.mock.calls.map((c) => ((c as unknown as [string, RequestInit])[1].headers as Record<string, string>)["webhook-timestamp"]);
    expect(new Set(stamps).size).toBe(MAX_ATTEMPTS); // fresh timestamp per attempt
    expect((await outbox(t))[0]).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS, lastStatus: 503 });
    expect((await activity(t)).map((a) => a.type)).toEqual(["notification_failed"]);
  });

  it("4xx fails immediately (no retries)", async () => {
    const fetchMock = vi.fn(async () => new Response("bad sig", { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const { t, bob, toolId } = await setup();
    await bob.mutation(api.presentation.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await outbox(t))[0]).toMatchObject({ status: "failed", lastStatus: 401 });
  });

  it("with n8n down, user actions still succeed; deliveries end up failed and visible to admins", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed: ECONNREFUSED"); }));
    const { t, alice, bob, toolId } = await setup();

    const loanId = await bob.mutation(api.presentation.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await alice.mutation(api.presentation.loans.decide, { loanId, decision: "approved" });
    expect((await bob.query(api.presentation.loans.listMine, { today: day(0) })).approved).toHaveLength(1);

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const rows = await outbox(t);
    expect(rows.map((r) => r.status)).toEqual(["failed", "failed"]);
    expect(rows[0].lastError).toContain("ECONNREFUSED");

    await t.run(async (ctx) => {
      const ada = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", "alice@example.com")).first();
      await ctx.db.patch("users", ada!._id, { role: "admin" });
    });
    expect(await alice.query(api.presentation.admin.failedDeliveries, {})).toHaveLength(2);
  });

  it("an admin retry after fixing n8n delivers with the same event id", async () => {
    let up = false;
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: up ? 200 : 400 })));
    const { t, alice, bob, toolId } = await setup();
    await bob.mutation(api.presentation.loans.request, { toolId, startDate: day(1), endDate: day(2) });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const [failed] = await outbox(t);
    expect(failed.status).toBe("failed");

    await t.run(async (ctx) => {
      const a = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", "alice@example.com")).first();
      await ctx.db.patch("users", a!._id, { role: "admin" });
    });
    up = true;
    await alice.mutation(api.presentation.admin.retryFailedDelivery, { deliveryId: failed._id });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await outbox(t))[0]).toMatchObject({ status: "delivered", eventId: failed.eventId });
    expect((await activity(t)).map((a) => a.type)).toEqual(["notification_sent"]);
  });
});

describe("signed n8n → Convex endpoints", () => {
  beforeEach(() => {
    vi.stubEnv("CONVEX_INBOUND_SECRET", IN_SECRET);
    // Keep deliveries out of the way: no URL → they just retry in the background.
  });

  async function post(
    t: Awaited<ReturnType<typeof setup>>["t"],
    path: string,
    body: unknown,
    opts: { secret?: string; id?: string; at?: number; tamper?: (h: Record<string, string>) => void; rawBody?: string } = {},
  ) {
    const raw = opts.rawBody ?? JSON.stringify(body);
    const headers: Record<string, string> = {
      ...(await signWebhook(opts.secret ?? IN_SECRET, opts.id ?? `msg_${crypto.randomUUID()}`, raw, opts.at ?? Date.now() / 1000)),
      "content-type": "application/json",
    };
    opts.tamper?.(headers);
    return t.fetch(path, { method: "POST", headers, body: raw });
  }

  async function approvedLoanDueTomorrow() {
    const s = await setup();
    const loanId = await s.bob.mutation(api.presentation.loans.request, { toolId: s.toolId, startDate: day(0), endDate: day(1) });
    await s.alice.mutation(api.presentation.loans.decide, { loanId, decision: "approved" });
    return { ...s, loanId };
  }

  it("due-reminders returns today's reminders with reminderKeys", async () => {
    const { t, loanId } = await approvedLoanDueTomorrow();
    const res = await post(t, "/api/due-reminders", {});
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.today).toBe(day(0));
    expect(json.reminders).toEqual([
      expect.objectContaining({ loanId, reminderKey: `${loanId}:${day(0)}`, kind: "due_tomorrow", recipientEmail: "bob@example.com", toolName: "Drill" }),
    ]);
  });

  it("rejects unsigned, tampered, replayed-with-new-id and stale requests with 401", async () => {
    const { t } = await setup();
    expect((await t.fetch("/api/due-reminders", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await post(t, "/api/due-reminders", {}, { tamper: (h) => (h["webhook-id"] = "msg_other") })).status).toBe(401);
    expect((await post(t, "/api/due-reminders", {}, { tamper: (h) => (h["webhook-signature"] = "v1," + btoa("x".repeat(32))) })).status).toBe(401);
    expect((await post(t, "/api/due-reminders", {}, { at: Date.now() / 1000 - 600 })).status).toBe(401);
    expect((await post(t, "/api/due-reminders", {}, { secret: OLD_IN_SECRET })).status).toBe(401);
    // Tampered body: sign one body, send another.
    const signed = await signWebhook(IN_SECRET, "msg_1", "{}", Date.now() / 1000);
    expect((await t.fetch("/api/due-reminders", { method: "POST", headers: { ...signed }, body: '{"today":"2020-01-01"}' })).status).toBe(401);
  });

  it("accepts the previous secret during a rotation", async () => {
    vi.stubEnv("CONVEX_INBOUND_SECRET_PREVIOUS", OLD_IN_SECRET);
    const { t } = await setup();
    expect((await post(t, "/api/due-reminders", {}, { secret: OLD_IN_SECRET })).status).toBe(200);
  });

  it("answers 503 when not configured, 400 for bad payloads, 413 for huge bodies", async () => {
    const { t } = await setup();
    expect((await post(t, "/api/due-reminders", {}, { rawBody: "not json" })).status).toBe(400);
    expect((await post(t, "/api/due-reminders", { today: "tomorrow" })).status).toBe(400);
    expect((await post(t, "/api/reminder-status", { reminderKey: "x" })).status).toBe(400);
    expect((await post(t, "/api/reminder-status", { reminderKey: "x", status: "sent", role: "admin" })).status).toBe(400); // unknown reminderKey (extra fields are never read)
    expect((await post(t, "/api/due-reminders", { pad: "x".repeat(20_000) })).status).toBe(413);
    vi.stubEnv("CONVEX_INBOUND_SECRET", "");
    expect((await post(t, "/api/due-reminders", {})).status).toBe(503);
  });

  it("reminder-status: same key twice → one record; different body → 422; replayed id → no-op", async () => {
    const { t, loanId } = await approvedLoanDueTomorrow();
    const reminderKey = `${loanId}:${day(0)}`;

    const first = await post(t, "/api/reminder-status", { reminderKey, status: "sent", channel: "email" });
    expect(first.status).toBe(200);
    // n8n retried with a new webhook-id (e.g. the response was lost): same body → still one record.
    const again = await post(t, "/api/reminder-status", { channel: "email", status: "sent", reminderKey });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ result: "already recorded" });

    const conflict = await post(t, "/api/reminder-status", { reminderKey, status: "failed", error: "SMTP" });
    expect(conflict.status).toBe(422);

    const rows = (await activity(t)).filter((a) => a.idempotencyKey === reminderKey);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "reminder_sent", loanId });

    // The reminder isn't offered again today.
    expect((await (await post(t, "/api/due-reminders", {})).json()).reminders).toEqual([]);

    // Exact replay (same webhook-id) of something already processed → 200, no new rows.
    const id = "msg_replay";
    await post(t, "/api/automation-error", { workflow: "B", message: "x" }, { id });
    expect((await post(t, "/api/automation-error", { workflow: "B", message: "x" }, { id })).status).toBe(200);
    expect((await activity(t)).filter((a) => a.type === "automation_error")).toHaveLength(1);
  });

  it("only POST is routed", async () => {
    const { t } = await setup();
    expect((await t.fetch("/api/due-reminders", { method: "GET" })).status).toBeGreaterThanOrEqual(400);
    expect((await t.fetch("/api/anything-else", { method: "POST" })).status).toBe(404);
  });
});
