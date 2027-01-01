import { defineSchema, defineTable } from "convex/server";
import { v, type Validator } from "convex/values";
import { LOAN_STATUSES } from "./domain/loan";
import { CATEGORIES, CONDITIONS } from "./domain/tool";
import { ROLES } from "./domain/user";

/** v.union of string literals from a domain constant, so schema and domain can't drift. */
function literals<T extends string>(values: readonly [T, ...T[]]): Validator<T, "required", never> {
  return v.union(...values.map((value) => v.literal(value))) as unknown as Validator<T, "required", never>;
}

export const roleValidator = literals(ROLES);
export const categoryValidator = literals(CATEGORIES);
export const conditionValidator = literals(CONDITIONS);
export const loanStatusValidator = literals(LOAN_STATUSES);

export const domainEventTypeValidator = v.union(
  v.literal("loan.requested"),
  v.literal("loan.approved"),
  v.literal("loan.declined"),
  v.literal("loan.cancelled"),
  v.literal("loan.returned"),
);

/*
 * Index names list their fields in order (`by_owner_and_status`), and repository
 * methods mirror them (`listByOwnerAndStatus`). Dates on loans are "YYYY-MM-DD"
 * strings (sortable); event times are epoch milliseconds.
 */
export default defineSchema({
  users: defineTable({
    /** Clerk identity as seen by Convex (issuer + subject). Unique per user. */
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.union(v.string(), v.null()),
    role: roleValidator,
    trustedLender: v.boolean(),
  })
    .index("by_tokenIdentifier", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
    /** False when deleted (and, in future, when the owner pauses a listing). */
    isListed: v.boolean(),
    createdAt: v.number(),
    /** Soft delete: kept so loan history still shows the tool. */
    deletedAt: v.optional(v.number()),
  })
    .index("by_owner", ["ownerId"])
    .index("by_isListed_and_category", ["isListed", "category"]),

  loans: defineTable({
    toolId: v.id("tools"),
    /** Denormalized from the tool so "incoming requests" is one index read. */
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatusValidator,
    /** Short note from the borrower (≤ 300 chars). */
    message: v.optional(v.string()),
    createdAt: v.number(),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    cancelledAt: v.optional(v.number()),
  })
    .index("by_tool_and_status", ["toolId", "status"])
    .index("by_borrower_and_status", ["borrowerId", "status"])
    .index("by_owner_and_status", ["ownerId", "status"])
    .index("by_status_and_endDate", ["status", "endDate"]),

  /** What automation did for each loan; shown as the loan's activity timeline. */
  automationEvents: defineTable({
    loanId: v.optional(v.id("loans")),
    type: v.union(
      v.literal("notification_sent"),
      v.literal("notification_failed"),
      v.literal("reminder_sent"),
      v.literal("reminder_failed"),
      v.literal("automation_error"),
    ),
    /** webhook-id, reminderKey or outbox eventId: one event per key. */
    idempotencyKey: v.string(),
    /** Hash of the request body: same key + different body → 422. */
    payloadHash: v.optional(v.string()),
    channel: v.optional(v.string()),
    detail: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_loan", ["loanId"])
    .index("by_idempotencyKey", ["idempotencyKey"]),

  /** Transactional outbox: written with the state change, delivered to n8n by an action. */
  outbox: defineTable({
    eventId: v.string(),
    type: domainEventTypeValidator,
    loanId: v.id("loans"),
    /** Payload schema version sent as `v`. */
    schemaVersion: v.number(),
    status: v.union(v.literal("pending"), v.literal("delivering"), v.literal("delivered"), v.literal("failed")),
    attempts: v.number(),
    nextAttemptAt: v.number(),
    leaseUntil: v.optional(v.number()),
    lastStatus: v.optional(v.number()),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_status_and_nextAttemptAt", ["status", "nextAttemptAt"])
    .index("by_eventId", ["eventId"]),

  /** Inbound webhook-ids already processed (replay → 2xx no-op). Kept ≥ the retry horizon. */
  processedWebhookEvents: defineTable({
    webhookId: v.string(),
    receivedAt: v.number(),
  })
    .index("by_webhookId", ["webhookId"])
    .index("by_receivedAt", ["receivedAt"]),
});
