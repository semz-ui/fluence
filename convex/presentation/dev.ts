/**
 * Demo helpers for local development and reviewers. INTERNAL: callable only
 * from the CLI or dashboard (`npx convex run presentation/dev:seed`), never by
 * a client. They write to the tables directly and skip business rules on
 * purpose, to create states the app wouldn't let you create (a loan 6 days
 * overdue with its reminder history) so every screen and workflow can be shown.
 */
import { v } from "convex/values";
import type { LoanId } from "../domain/ids";
import { addDays, parseIsoDate, type IsoDate } from "../domain/isoDate";
import { ESCALATE_AFTER_DAYS, OVERDUE_REMINDER_DAY, reminderKey } from "../domain/loan";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { systemClock } from "../infrastructure/clock";
import { internalMutation } from "./_builders";

/** Moves a loan so it ends `endOffsetDays` from today (negative = in the past), keeping its length. */
export const shiftLoanDates = internalMutation({
  args: { loanId: v.id("loans"), endOffsetDays: v.number() },
  handler: async (ctx, { loanId, endOffsetDays }) => {
    const loan = await ctx.db.get("loans", loanId);
    if (!loan) throw new Error("Loan not found");
    const length = Math.round((Date.parse(loan.endDate) - Date.parse(loan.startDate)) / 86_400_000);
    const endDate = addDays(systemClock.today(), Math.trunc(endOffsetDays));
    const startDate = addDays(parseIsoDate(endDate, "endDate"), -length);
    await ctx.db.patch("loans", loanId, { startDate, endDate });
    return { startDate, endDate, status: loan.status };
  },
});

// ── Demo data ────────────────────────────────────────────────────────────────

type Db = MutationCtx["db"];
type Category = Doc<"tools">["category"];
type Condition = Doc<"tools">["condition"];

/** A timestamp on a given UTC day, e.g. at("2027-01-05", 9.5) = 09:30. */
const at = (day: string, hours: number) => Date.parse(`${day}T00:00:00Z`) + Math.round(hours * 3_600_000);

async function neighbor(db: Db, key: string, name: string, trustedLender = false): Promise<Id<"users">> {
  const tokenIdentifier = `seed|${key}`;
  const existing = await db
    .query("users")
    .withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", tokenIdentifier))
    .unique();
  if (existing) return existing._id;
  return db.insert("users", { tokenIdentifier, name, email: `${key}@example.com`, role: "user", trustedLender });
}

async function tool(db: Db, ownerId: Id<"users">, name: string, category: Category, condition: Condition, description: string) {
  const mine = await db.query("tools").withIndex("by_owner", (q) => q.eq("ownerId", ownerId)).take(100);
  const existing = mine.find((t) => t.name === name && t.isListed);
  if (existing) return existing._id;
  return db.insert("tools", { ownerId, name, category, condition, description, isListed: true, createdAt: Date.now() - 30 * 86_400_000 });
}

type Event = "loan.requested" | "loan.approved" | "loan.declined" | "loan.cancelled" | "loan.returned";

/**
 * A loan with the history LendLoop would have recorded for it: the status
 * timestamps, one "notification sent" per change, and the reminders that were
 * due on past days (keyed exactly like the real reminderKeys, so n8n won't
 * send them again).
 */
async function loan(
  db: Db,
  spec: {
    toolId: Id<"tools">;
    borrowerId: Id<"users">;
    start: IsoDate;
    end: IsoDate;
    status: Doc<"loans">["status"];
    requestedAt: number;
    decidedAt?: number;
    returnedAt?: number;
    cancelledAt?: number;
    message?: string;
    remindersUpTo?: IsoDate;
  },
) {
  const t = await db.get("tools", spec.toolId);
  if (!t) throw new Error("seed: tool missing");
  const loanId = await db.insert("loans", {
    toolId: spec.toolId,
    ownerId: t.ownerId,
    borrowerId: spec.borrowerId,
    startDate: spec.start,
    endDate: spec.end,
    status: spec.status,
    message: spec.message,
    createdAt: spec.requestedAt,
    decidedAt: spec.decidedAt,
    returnedAt: spec.returnedAt,
    cancelledAt: spec.cancelledAt,
  });

  const notify = (type: Event, when: number | undefined) =>
    when === undefined
      ? Promise.resolve()
      : db
          .insert("automationEvents", {
            loanId,
            type: "notification_sent",
            idempotencyKey: `seed:${loanId}:${type}`,
            channel: "n8n",
            detail: type,
            createdAt: when + 4_000,
          })
          .then(() => undefined);
  await notify("loan.requested", spec.requestedAt);
  if (spec.status === "approved" || spec.status === "returned") await notify("loan.approved", spec.decidedAt);
  if (spec.status === "declined") await notify("loan.declined", spec.decidedAt);
  await notify("loan.cancelled", spec.cancelledAt);
  await notify("loan.returned", spec.returnedAt);

  // Reminders n8n sent at 09:00 UTC on each past cadence day (−1, 0, +3, then the lender at +4).
  if (spec.remindersUpTo && spec.decidedAt !== undefined) {
    for (const offset of [-1, 0, OVERDUE_REMINDER_DAY, ESCALATE_AFTER_DAYS]) {
      const day = addDays(spec.end, offset);
      const stillOut = spec.returnedAt === undefined || at(day, 9) < spec.returnedAt;
      if (day > spec.remindersUpTo || at(day, 9) < spec.decidedAt || !stillOut) continue;
      await db.insert("automationEvents", {
        loanId,
        type: "reminder_sent",
        idempotencyKey: reminderKey(loanId as string as LoanId, day),
        channel: "email",
        createdAt: at(day, 9) + 30_000,
      });
    }
  }
  return loanId;
}

/**
 * Seeds a believable neighborhood so every screen has something to show.
 *
 *   npx convex run presentation/dev:seed                       # neighbors only
 *   npx convex run presentation/dev:seed '{"email":"you@example.com","makeAdmin":true}'
 *
 * With `email` (sign in once first, so your user exists), you also get your
 * own listings, an incoming request, a loan 6 days overdue with its full
 * reminder history, something you're borrowing, and past requests.
 * Re-running is safe: it does nothing that's already been seeded.
 */
export const seed = internalMutation({
  args: { email: v.optional(v.string()), makeAdmin: v.optional(v.boolean()) },
  handler: async (ctx, { email, makeAdmin }) => {
    const db = ctx.db;
    const today = systemClock.today();
    const day = (offset: number) => addDays(today, offset);
    const created: string[] = [];

    const priya = await neighbor(db, "priya", "Priya", true);
    const marco = await neighbor(db, "marco", "Marco");
    const jun = await neighbor(db, "jun", "Jun");

    const firstRun = (await db.query("tools").withIndex("by_owner", (q) => q.eq("ownerId", priya)).first()) === null;
    const drill = await tool(db, priya, "Cordless drill", "power_tools", "good", "18 V with two batteries and a bit set.");
    const ladder = await tool(db, priya, "Extension ladder (3 m)", "hand_tools", "good", "Aluminium, folds to 1.5 m.");
    const washer = await tool(db, marco, "Pressure washer", "cleaning", "fair", "Great for patios. Bring your own hose.");
    const trimmer = await tool(db, marco, "Hedge trimmer", "garden", "good", "Electric, 50 cm blade.");
    const tile = await tool(db, jun, "Tile cutter", "hand_tools", "new", "Manual, cuts up to 60 cm.");
    const stove = await tool(db, jun, "Camping stove", "camping", "good", "Two burners; gas canister not included.");

    if (firstRun) {
      // Marco has Priya's ladder, 5 days overdue: borrower reminders done, Priya flagged.
      await loan(db, {
        toolId: ladder, borrowerId: marco, start: day(-9), end: day(-5), status: "approved",
        requestedAt: at(day(-11), 18), decidedAt: at(day(-10), 8.5), remindersUpTo: day(-1),
        message: "For clearing the gutters this weekend.",
      });
      // Jun is waiting on Marco.
      await loan(db, { toolId: washer, borrowerId: jun, start: day(3), end: day(4), status: "pending", requestedAt: Date.now() - 2 * 3_600_000 });
      // Priya borrowed Jun's tile cutter and returned it on time.
      await loan(db, {
        toolId: tile, borrowerId: priya, start: day(-20), end: day(-17), status: "returned",
        requestedAt: at(day(-23), 12), decidedAt: at(day(-22), 19), returnedAt: at(day(-17), 17), remindersUpTo: day(-1),
      });
      created.push("neighbors Priya (Trusted Lender), Marco and Jun, 6 tools, 3 loans");
    }

    if (email) {
      const me = await db.query("users").withIndex("by_email", (q) => q.eq("email", email)).first();
      if (!me) throw new Error(`No user with email ${email}. Sign in to the app once, then run the seed again.`);
      if (makeAdmin && me.role !== "admin") {
        await db.patch("users", me._id, { role: "admin" });
        created.push(`${email} is now an admin`);
      }
      const mine = await db.query("tools").withIndex("by_owner", (q) => q.eq("ownerId", me._id)).take(100);
      if (!mine.some((t) => t.name === "Sewing machine")) {
        const sewing = await tool(db, me._id, "Sewing machine", "other", "good", "Basic model, spare needles in the case.");
        const carpet = await tool(db, me._id, "Carpet cleaner", "cleaning", "fair", "Shampoo not included.");
        await tool(db, me._id, "Pasta maker", "kitchen", "new", "Hand-crank, with spaghetti and tagliatelle cutters.");

        // Jun has your sewing machine, 6 days overdue, with its full reminder history.
        await loan(db, {
          toolId: sewing, borrowerId: jun, start: day(-10), end: day(-6), status: "approved",
          requestedAt: at(day(-12), 20), decidedAt: at(day(-11), 9), remindersUpTo: day(-1),
          message: "Hemming curtains for the new flat. Thank you!",
        });
        // Marco is waiting for your answer.
        await loan(db, {
          toolId: carpet, borrowerId: marco, start: day(2), end: day(3), status: "pending",
          requestedAt: Date.now() - 45 * 60_000, message: "Spilled coffee on the rug, oops.",
        });
        // You're borrowing Priya's drill, due back tomorrow (today's reminder is n8n's job).
        await loan(db, { toolId: drill, borrowerId: me._id, start: day(-2), end: day(1), status: "approved", requestedAt: at(day(-4), 10), decidedAt: at(day(-4), 13) });
        // You're waiting on Jun.
        await loan(db, { toolId: stove, borrowerId: me._id, start: day(5), end: day(7), status: "pending", requestedAt: Date.now() - 26 * 3_600_000 });
        // Past: Marco declined; you returned Priya's ladder.
        await loan(db, { toolId: trimmer, borrowerId: me._id, start: day(-30), end: day(-29), status: "declined", requestedAt: at(day(-33), 11), decidedAt: at(day(-33), 15) });
        await loan(db, {
          toolId: ladder, borrowerId: me._id, start: day(-40), end: day(-38), status: "returned",
          requestedAt: at(day(-42), 9), decidedAt: at(day(-42), 10), returnedAt: at(day(-38), 16), remindersUpTo: day(-1),
        });
        created.push(`for ${email}: 3 listings, 1 incoming request, 1 overdue loan you lent, 1 loan you're borrowing, 3 past or pending requests`);
      }
    }
    return created.length > 0 ? created : ["Nothing to do: already seeded."];
  },
});
