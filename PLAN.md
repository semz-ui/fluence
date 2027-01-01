# LendLoop — Project Plan

> **Borrow what you need. Lend what you don't.**

LendLoop is a neighborhood tool-lending board. Neighbors list tools they're willing to lend, request to borrow from each other, and get automated notifications and reminders through n8n.

This document covers what we're building, how it fits together, and the order we'll build it in.

> Updated after the research in [`reports/LendLoop design and engineering principles.md`](./reports/LendLoop%20design%20and%20engineering%20principles.md): custom auth builders, `today` passed into queries, Standard Webhooks signing, an outbox with explicit retry rules, n8n secrets in credentials, and a gentler reminder cadence.

---

## 1. Stack

| Layer | Choice | Purpose |
|---|---|---|
| Frontend | **Next.js (App Router)** + TypeScript | UI, routing, server components |
| Auth | **Clerk** | Sign-in and sessions; issues the JWT that Convex trusts |
| Data / backend | **Convex** | Database, queries and mutations, RBAC enforcement, HTTP endpoints, scheduled actions |
| Automation | **n8n** (self-hosted with Docker) | Notification and overdue-reminder workflows |
| Styling | Tailwind CSS (suggested) | Minimal, clean layout |

---

## 2. Engineering principles

These principles guide every decision. Each one maps to an evaluation criterion. **If time is tight, protect 2.1, 2.4, 2.5 and 2.7 first.**

### 2.1 The server enforces the rules; the UI only hides buttons
All authorization lives in Convex. The client is treated as untrusted.
- Every Convex function is built with a **custom builder** from `convex/presentation/_builders.ts`: `publicQuery`, `authedQuery` / `authedMutation`, `adminQuery` / `adminMutation`, or `internal*`. The builder resolves `ctx.actor` (user + role) **before** the handler runs, so a check can't be forgotten.
- Raw `query` / `mutation` / `action` imports are banned outside `_builders.ts` by ESLint.
- Per-resource rules (`canEditTool`, `canDecide`, …) are pure domain policies called by use cases.
- Functions called by n8n or the scheduler are `internal*`, so the browser can't call them.
- **Test:** if someone calls the mutation from the browser console, it must still refuse.

### 2.2 Deny by default, least privilege
- New users get `role: "user"`. Admin is granted only through an internal mutation or seed script, never from the client.
- Queries return only the fields the view needs. The public list returns `{ name, category }` and nothing more.
- Each HTTP endpoint does one narrow job. There's no generic "run query" endpoint.

### 2.3 Send each system only the data it needs
- n8n receives the recipient's name and email, the tool name, the dates and the status. It never gets whole user or loan documents.
- Owner identity isn't exposed publicly. Contact details are shared only once a request is approved.
- The reason for each field in each payload is documented in the README.

### 2.4 Make invalid states impossible
- Loan status follows a fixed set of allowed changes, checked in a single `assertTransition(from, to)`.
- **Overdue** and **availability** are calculated, not stored. A single source of truth means nothing can drift.
- Convex queries can't read the clock (`Date.now()` breaks caching and is linted). Queries take a client-supplied `today: "YYYY-MM-DD"` argument; the `Clock` port is used only in mutations and actions.
- Convex validators plus TypeScript catch bad shapes. Business rules catch bad meaning: overlapping dates, borrowing your own tool, an end date before the start date.

### 2.5 Every write from outside can be retried safely
- **Two keys:** a signed `webhook-id` (random event ID) deduplicates *deliveries*; a semantic `reminderKey` (`loanId:YYYY-MM-DD` in a fixed timezone) deduplicates *reminders*.
- Same key + same payload → `200` (no-op); same key + different payload → `422`. Dedupe records are kept at least as long as the retry window.
- The mutation looks up the key and inserts only if it's missing, so a retry does nothing.
- Retries are allowed only where the write is idempotent.

### 2.6 Keep the user's action separate from side effects
- User mutations never wait on n8n. They commit, then schedule the webhook with `ctx.scheduler.runAfter(0, …)`.
- If n8n is down, the app keeps working and notifications catch up later. This is a small outbox pattern with no extra infrastructure.

### 2.7 Failures must be visible
- Convex scheduled actions and HTTP actions run **at most once** and are never retried by the platform, so the outbox implements its own retries (§3.3) and a dead-letter `failed` state.
- Retries with backoff on n8n HTTP and send nodes.
- An error workflow is attached to every workflow.
- Failures are recorded as `automationEvents` and shown on the loan, so the bonus feature also serves as monitoring.

### 2.8 Secrets live in config, never in code
- Convex env vars (read via the typed `env` from `_generated/server`), n8n **Credentials** for integration secrets, a committed `.env.example`, a git-ignored `.env.local`.
- n8n keeps env access from nodes **blocked** (`N8N_BLOCK_ENV_ACCESS_IN_NODE=true`, the 2.0+ default); otherwise any workflow could read the DB password and encryption key.
- One secret per direction (`N8N_INBOUND_SECRET`, `CONVEX_INBOUND_SECRET`), so a single leak doesn't expose both.
- Exported workflow JSON is scanned for secrets before every commit.

### 2.9 Keep it simple and boring
- No extra libraries for things Convex or n8n already do (no Redux, tRPC or separate queue).
- Small, single-purpose modules with obvious names, following the layers in section 3.
- An abstraction is added only after the same thing appears a second time.

### 2.10 Write down the why
- Comments explain *why*, never *what*.
- The README has a **Decisions** section: "Chose X over Y because Z".

### 2.11 Test the risky parts
Not full coverage, just tests for the important guarantees, in two tiers:
- **Plain Vitest** (most tests): domain (transition table, `DateRange`, `can*` policies, `isOverdue(today)`) and use cases against in-memory repos and a `FixedClock`.
- **`convex-test` (edge-runtime):** role enforcement via `t.withIdentity`, the outbox chain with fake timers and a stubbed `fetch`, and `http.ts` via `t.fetch`. It doesn't run crons or enforce limits, so call the sweep directly and do one manual end-to-end run.

What they must prove:
- **RBAC:** a user can't edit someone else's listing or approve a request on a tool they don't own.
- **Status changes:** you can't return a declined loan.
- **Idempotency:** the same write-back twice produces one record.
- **Signatures:** a tampered body, tampered `webhook-id` or stale timestamp is rejected; a replayed `webhook-id` is a `2xx` no-op.

---

## 3. Architecture

**In one line:** *Clean Architecture (pragmatic) on the Convex server, MVVM (hooks as ViewModels) in the Next.js UI, and event-driven integration with n8n through a transactional outbox.*

### 3.1 System overview

```
┌────────────────────────── Next.js (App Router) ──────────────────────────┐
│  Public page (Server Component)      App screens (MVVM)                  │
│  fetchQuery in Suspense → public     View ◄─ ViewModel hook ─► Convex API│
└───────────────────────────────┬──────────────────────────────────────────┘
                                │  Clerk JWT
┌───────────────────────────────▼─────────── Convex ───────────────────────┐
│  presentation/   thin controllers: query / mutation / httpAction         │
│        │         (auth → validate args → use case → DTO)                 │
│  application/    use cases + ports (interfaces)                          │
│        │                                                                 │
│  domain/         entities, value objects, rules (no Convex imports)      │
│        ▲                                                                 │
│  infrastructure/ repos (ctx.db), outbox publisher, n8n webhook client    │
└───────────────────┬────────────────────────────────▲─────────────────────┘
       signed POST  │                                │ signed GET/POST
┌───────────────────▼──────────── n8n ───────────────┴─────────────────────┐
│  A: request notification   B: daily overdue reminders   C: error handler │
└──────────────────────────────────────────────────────────────────────────┘
```

### 3.2 Server: Clean Architecture, adapted for Convex

**Dependency rule:** source code dependencies point **inward only**.

```
Frameworks & drivers   Convex functions, ctx.db, scheduler, fetch, Clerk
  └─ Interface adapters   controllers, repositories, presenters (DTO mappers), n8n client
       └─ Application        use cases (RequestLoan, DecideLoan, RecordReminder…) + ports
            └─ Domain           entities, value objects, loan state machine, domain errors
```

| Layer | Folder | Contains | May import |
|---|---|---|---|
| Domain | `convex/domain/` | `Loan`, `Tool`, `Actor`, `DateRange`, `assertTransition`, `isOverdue`, `canEditTool`, domain errors | nothing |
| Application | `convex/application/` | Use cases (one function each), ports: `ToolRepo`, `LoanRepo`, `UserRepo`, `AutomationRepo`, `EventPublisher`, `Clock` | domain |
| Infrastructure | `convex/infrastructure/` | `ctx.db` repo implementations, outbox publisher, HMAC, n8n webhook client, clock | application, domain, Convex |
| Presentation | `convex/presentation/` | `_builders.ts` (the only file using raw Convex builders), exported functions built from it, DTO mappers, error mapping | everything (composition root) |

**A vertical slice:**
```ts
// domain/loan.ts: pure, no Convex
export function assertTransition(from: LoanStatus, to: LoanStatus): void { /* table of legal moves */ }

// application/loans/decideLoan.ts: depends only on ports
export async function decideLoan(
  deps: { loans: LoanRepo; tools: ToolRepo; events: EventPublisher; clock: Clock },
  actor: Actor,
  input: { loanId: LoanId; decision: "approved" | "declined" },
) {
  const loan = (await deps.loans.get(input.loanId)) ?? notFound("loan");
  const tool = (await deps.tools.get(loan.toolId)) ?? notFound("tool");
  if (!canDecide(actor, tool)) forbidden();
  assertTransition(loan.status, input.decision);
  await deps.loans.updateStatus(loan.id, input.decision, deps.clock.now());
  await deps.events.publish({ type: `loan.${input.decision}`, loanId: loan.id });
}

// presentation/loans.ts: thin controller. authedMutation has already loaded ctx.actor
export const decide = authedMutation({
  args: { loanId: v.id("loans"), decision: v.union(v.literal("approved"), v.literal("declined")) },
  handler: async (ctx, args) => decideLoan(makeDeps(ctx), ctx.actor, args),
});
```

**Adjustments for Convex** (worth repeating in the README):

| Textbook Clean Architecture | Our adaptation | Why |
|---|---|---|
| Generic repository / ORM | Small repos wrapping `ctx.db` with **index-aware methods** (`listByOwner`, `findApprovedOverlapping`) | A generic `find(filter)` would hide full table scans |
| Unit of Work / transactions | **None.** Each mutation is already one ACID transaction | Don't rebuild what the platform guarantees |
| Event bus | `EventPublisher` port → **outbox table** written in the same transaction → scheduler delivers to n8n | Transactional outbox with no extra infrastructure |
| DI container | Plain `makeDeps(ctx)` function as the composition root | Explicit, library-free, easy to fake in tests |
| Every read goes through a use case | **Light CQRS:** read-side query services can be thinner, still mapped to DTOs | Keeps reactive queries simple; reads have no invariants to protect |
| Classes and interfaces everywhere | Use cases are **functions**; interfaces exist **only at real boundaries** (DB, events, clock) | Avoids file sprawl and ceremony |
| Use cases compose freely | **One use case = one transaction.** Repos call `ctx.db` directly and never `ctx.runQuery` / `ctx.runMutation` | Each `ctx.run*` is a separate transaction and loses atomicity |
| Exceptions propagate | Domain throws typed errors; the **builder maps them to `ConvexError({ code })`** | Other errors reach production clients without details |
| Inject a clock everywhere | `Clock` only in mutations/actions; **queries take `today`** | `Date.now()` in queries breaks Convex caching |
| Repository `find(predicate)` | Method names mirror an index (`listByOwnerAndStatus`) and indexes are named after their fields (`by_owner_and_status`) | `.filter` / unbounded `.collect` are linted |

Validation is split by responsibility: Convex `v` validators check **shape** at the edge, and the domain checks **meaning** (date order, overlaps, ownership, transitions). Neither repeats the other.

Reactivity is unaffected: repos call `ctx.db` inside the query handler, so Convex still tracks the reads.

### 3.3 Integration: transactional outbox and adapters at the edges

```
mutation ──(same txn)──► state change + outbox row {eventId, type, payload, status: pending}
                                 │
                 ctx.scheduler.runAfter(0, deliverEvent)        + sweep cron every minute
                                 ▼                                (re-dispatches due/expired rows)
internal action deliverEvent:
   1. claim: internalMutation sets status=delivering, leaseUntil=now+60s (skip if already claimed)
   2. build minimal payload → sign NOW (Standard Webhooks) → POST n8n with a 15–30 s timeout
   3. record outcome in ONE internalMutation:
        2xx                     → delivered, record automationEvent
        408 / 429 / 5xx / network → pending, attempts++, nextAttemptAt = full-jitter backoff
                                    (honour Retry-After); after N attempts → failed
        3xx / other 4xx         → failed immediately (poison message)
        410                     → failed + disable endpoint
   failed = dead-letter: visible in the admin view and on the loan timeline

n8n ──signed──► httpAction: verify signature + timestamp → validate → internalMutation (use case)
                                                        └─ idempotent by webhook-id / reminderKey
```

- **Outbound contract:** a versioned `LoanEventPayload` (`v: 1`) built from a minimal set of fields. This is where data minimization is enforced.
- **Inbound contract:** `httpAction`s never touch `ctx.db` directly. They verify, parse, then call an `internalMutation` that runs a use case.
- n8n is replaceable (e.g. Resend or Inngest) by swapping one adapter; domain and use cases don't change.
- **Signed per attempt, not per event:** the timestamp and signature are created when each attempt is sent, so retries after the 5-minute window aren't rejected as replays.
- **Alternative:** Convex's Workpool component provides retries with backoff and jitter. The hand-written loop is chosen to keep the retry rules visible and testable; Workpool is noted as the production option.

### 3.4 UI: MVVM with hooks as ViewModels

| MVVM | In our React app |
|---|---|
| **Model** | Convex API and DTOs (`api.loans.*`, `LoanDTO`) |
| **ViewModel** | A custom hook per screen, e.g. `useIncomingRequestsVM()`. It owns data fetching, mutations, UI state (loading, empty, error, pending) and formatting |
| **View** | Presentational components that render props and call commands. **No `useQuery` / `useMutation` inside Views** |

```ts
export function useIncomingRequestsVM() {
  const data = useQuery(api.loans.incoming);
  const decide = useMutation(api.loans.decide);
  const [pendingId, setPendingId] = useState<Id<"loans"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (id: Id<"loans">, fn: () => Promise<unknown>) => {
    setPendingId(id); setError(null);
    try { await fn(); } catch (e) { setError(toUserMessage(e)); } finally { setPendingId(null); }
  };

  return {
    state: data === undefined ? "loading" : data.length ? "ready" : "empty",
    rows: (data ?? []).map(toLoanRowVM),          // labels, badges, "Reminder sent 2 days ago"
    pendingId,
    error,
    approve: (id: Id<"loans">) => run(id, () => decide({ loanId: id, decision: "approved" })),
    decline: (id: Id<"loans">) => run(id, () => decide({ loanId: id, decision: "declined" })),
  };
}

// app/(app)/incoming/page.tsx: Server Component, guards itself
export default async function IncomingPage() {
  await auth.protect();
  return <IncomingScreen />;
}

// features/loans/IncomingScreen.tsx: "use client" (hooks need a client component)
export function IncomingScreen() {
  const vm = useIncomingRequestsVM();
  return <IncomingRequestsView {...vm} />;
}
```

- **Views** can be tested (or put in Storybook) by passing a fake VM object.
- **Convex reactivity** means approvals and returns update live for both borrower and lender, with no polling or cache invalidation.
- **ViewModels** also handle errors: `useQuery` throws on error, so each screen has an error boundary, and `ConvexError` codes map to user-facing messages or field errors.
- **The public page** has a static hero plus a Suspense-wrapped `fetchQuery` (or `preloadQuery` handed to a client VM if it should be live). With `cacheComponents`, anything that reads auth or `no-store` data must sit inside `<Suspense>`.
- **Route protection:** `proxy.ts` is a bare `clerkMiddleware()`. Every layout, page, route handler and Server Action under `app/(app)` calls `await auth.protect()` (admin pages add a role check), enforced by `@clerk/next/require-auth-protection`. Clerk deprecated path matching (`createRouteMatcher`) in 7.5.14. Convex is still the real data boundary.

### 3.5 Alternatives considered

| Rejected | Why |
|---|---|
| Microservices | One small domain; adds network failure modes for no gain |
| Next.js API routes as the backend | Duplicates Convex and splits the security boundary in two |
| Full DDD (aggregates, domain events everywhere) | Ceremony beyond the scope |
| Calling n8n directly from mutations | Mutations can't make network calls; it would also couple user actions to n8n uptime |
| Data fetching directly in components | Mixes UI state, formatting and rendering; hard to test |

### 3.6 Risks and mitigations
1. **Over-engineering:** no interface unless it sits at a real boundary; use cases are functions, not classes.
2. **Mapping overhead:** one DTO mapper per entity in `presentation/`. No separate entity, DTO and VM types unless they actually differ.
3. **Layer leaks:** ESLint enforces the dependency rule, raw-builder ban, View purity (no Convex or Clerk imports) and no cross-feature imports, plus the Convex plugin rules and `no-floating-promises` (see `eslint.config.mjs`).

---

## 4. Functional requirements

### 4.1 Public page (`/`)
- [ ] Company name **LendLoop** and a tagline.
- [ ] Read-only list of **available** tools from Convex, showing **name and category only** (no owner details, IDs or descriptions).
- [ ] A **"Sign in to lend or borrow"** button wired to Clerk.
- [ ] Backed by a dedicated public Convex query that returns only `{ name, category }`. Don't fetch everything and filter it in the UI.

### 4.2 Authenticated experience
Only signed-in users can:
- [ ] **List a tool**: name, category, condition, short description.
- [ ] **Request to borrow** a tool for a date range.
- [ ] **Approve or decline** requests on their own tools.
- [ ] **Mark a loan as returned**.

Views:
- [ ] **All tools**, with an availability status and a category filter.
- [ ] **My listings**: tools I own, with edit and delete.
- [ ] **My requests**: tools I've asked to borrow, with their status.
- [ ] **Incoming requests**: requests on my tools, with approve and decline.
- [ ] **(Bonus)** Automation activity on each loan, e.g. "Reminder sent 2 days ago".
- [ ] **Admin panel**: all listings, all loans, and a Trusted Lender toggle.

Categories: `power_tools`, `hand_tools`, `garden`, `kitchen`, `camping`, `cleaning`, `other`.
Condition values: `new`, `good`, `fair`, `worn`.

---

## 5. Roles and access control

Rules are **enforced in Convex functions**. The UI only hides controls; it never grants permission.

| Action | user | admin |
|---|---|---|
| View the public tool list | ✅ (also anonymous) | ✅ |
| Create a listing | ✅ | ✅ |
| Edit or delete a listing | own only | **any** (remove) |
| Request to borrow | ✅ (not their own tool) | ✅ |
| Approve or decline a request | owner of the tool only | — (optional) |
| Mark returned | owner of the tool only (borrower optional) | ✅ |
| View all loans | only loans they're part of | **all** |
| Mark a lender "Trusted Lender" | ❌ | ✅ |

### Implementation approach
- **Identity:** `ctx.auth.getUserIdentity()` inside the builders. The `users` row is keyed by `tokenIdentifier` (issuer + subject, Convex's recommended unique key). The client calls `users.store` once after sign-in (`components/providers/UserSync.tsx`); `identityQuery`/`identityMutation` are used only for that and `users.me`, before the row exists.
- **Role source of truth:** the `role` field on the Convex `users` table, defaulting to `user`. Admins are promoted with an internal mutation or seed script and are never self-assigned from the client. (An optional extra is to mirror the role into Clerk `publicMetadata` for the UI.)
- **Custom builders** in `convex/presentation/_builders.ts` (thin wrappers over Convex `query` / `mutation`; no extra dependency):
  - `publicQuery`: no auth; only for anonymous-safe data (`tools.listPublic`).
  - `authedQuery` / `authedMutation`: rejects anonymous calls, adds `ctx.actor` (user row + role).
  - `adminQuery` / `adminMutation`: additionally requires `role === "admin"`.
  - All map domain errors to `ConvexError({ code })`.
- **Per-resource policies** as pure functions in `convex/domain/user.ts`: `canEditTool`, `canDecide`, `canMarkReturned`, `canViewLoan`.
- **Validation:** Convex `v` validators on every argument, plus business checks: a valid date range, no borrowing your own tool, no overlapping approved loans, and legal status transitions only.
- **Internal functions** (`internalMutation` / `internalQuery`) for anything n8n or the scheduler calls, so they can't be reached from the client.
- **State machine** for requests: `pending → approved | declined | cancelled`, then `approved → returned`, with the overdue state derived from `status === approved && endDate < today` (see `domain/loan.ts`; `today` is a query argument).

---

## 6. Data model (Convex)

```ts
users:            { tokenIdentifier, name, email: string|null, role: "user"|"admin", trustedLender: boolean }
                  index: by_tokenIdentifier, by_email

tools:            { ownerId, name, category, condition, description, isListed: boolean, createdAt, deletedAt? }
                  // soft delete: deletedAt set + isListed false; loan history keeps the tool name
                  index: by_owner, by_isListed_and_category

loans:            { toolId, borrowerId, ownerId, startDate, endDate,
                    status: "pending"|"approved"|"declined"|"cancelled"|"returned",
                    message?, decidedAt?, returnedAt?, createdAt }
                  index: by_tool_and_status, by_borrower_and_status, by_owner_and_status,
                         by_status_and_endDate

automationEvents: { loanId, type: "notification_sent"|"notification_failed"|"reminder_sent"|"reminder_failed"|"automation_error",
                    idempotencyKey, payloadHash, channel, createdAt, detail? }
                  index: by_loan, by_idempotencyKey (unique by convention)

outbox:           { eventId, type, payload, version,
                    status: "pending"|"delivering"|"delivered"|"failed",
                    attempts, nextAttemptAt, leaseUntil?, lastStatus?, lastError?, createdAt }
                  index: by_status_and_nextAttemptAt, by_eventId

processedWebhookEvents: { webhookId, receivedAt }      // inbound dedupe, kept ≥ retry horizon
                  index: by_webhookId
```

**Availability** is computed: a tool is "available" if it is listed and has no approved loan covering `today` (passed in by the client).

---

## 7. n8n automation

### 7.1 Workflow A: Request notification (Convex → n8n)

```
Convex mutation (create/approve/decline/return)
   └─► outbox row written in the same transaction
   └─► schedule internal action (ctx.scheduler.runAfter(0, deliverEvent))
          └─► POST {N8N_WEBHOOK_URL}   (Standard Webhooks, signed at each attempt)
                 headers: webhook-id:        <eventId>
                          webhook-timestamp: <unix seconds>
                          webhook-signature: v1,<base64 HMAC-SHA256(secret, id.timestamp.body)>
                                             (space-separated list during secret rotation)
                 body:    { v: 1, type, loanId, toolName, recipientEmail,
                            recipientName, status, startDate, endDate }
n8n:
  Webhook node (Raw Body on, Respond: "Using Respond to Webhook node")
    → Crypto node: HMAC-SHA256 of id.timestamp.body, secret from a Crypto CREDENTIAL
    → Code node: crypto.timingSafeEqual against each v1 signature + |now − ts| ≤ 300 s
                 (never sees the secret)
    → IF invalid → Respond 401 and stop
    → Switch on type → send notification (email / Slack / Discord / mock log)
    → Respond 200
  Never use the Webhook node's "Only Run If" for this: it answers 200 on failure,
  so the outbox would record forged or misconfigured deliveries as delivered.
```

- **Data minimization:** send only what the message needs: the recipient's name and email, the tool name, the dates and the status. No phone numbers, no descriptions, no other user's email.
- The `deliverEvent` action follows the status-code rules in §3.3 (retry 408/429/5xx with full-jitter backoff; fail other 4xx immediately).
- Notification workflows don't store successful executions (`EXECUTIONS_DATA_SAVE_ON_SUCCESS=none`), so names and emails don't sit in n8n's database.

### 7.2 Workflow B: Due-date reminders (n8n → Convex → n8n → Convex)

```
Schedule Trigger (daily 09:00, fixed timezone)
  → HTTP Request: POST {CONVEX_SITE_URL}/api/due-reminders
        signed (Standard Webhooks; Crypto node with the CONVEX_INBOUND credential)
  → Convex decides WHO gets a reminder and WHEN (the cadence is a domain rule):
        due tomorrow (−1d), due today (0d), 3 days overdue (+3d); after that the loan is
        flagged to the lender and admin instead of emailing the borrower again
     returns the minimal list:
        [{ loanId, reminderKey, kind, borrowerName, borrowerEmail, toolName, endDate }]
  → Loop (continue on fail per item)
      → Send reminder (email / mock)
      → HTTP Request: POST {CONVEX_SITE_URL}/api/reminder-status   (signed)
            body: { reminderKey, status: "sent"|"failed" }
  → Convex httpAction verifies, then an internalMutation records it idempotently by reminderKey:
        same key + same body → 200 no-op · same key + different body → 422
```

### 7.3 Workflow C: Error workflow
- Set as the **Error Workflow** in the settings of A and B.
- Error Trigger → format execution ID, workflow name, node and error → post to a Slack or Discord channel, or a mock log, and POST (signed) to a Convex `/api/automation-error` endpoint so failures show up in the app. Alerts contain IDs and error messages only, no names or emails.

### 7.4 Security in both directions

| Concern | Approach |
|---|---|
| Authenticity | [Standard Webhooks](https://www.standardwebhooks.com/): HMAC-SHA256 over `id.timestamp.rawBody`, `whsec_` secrets, constant-time compare, signature list for zero-downtime rotation |
| Replay | Reject timestamps outside ±5 minutes; the event ID is **inside** the signature and deduped (`processedWebhookEvents`) |
| Secrets | Convex env vars (`npx convex env set`), n8n **Credentials** (never `$env`; env access stays blocked), `.env.local` git-ignored, `.env.example` committed |
| Exported JSON | Credentials referenced by name only, so no secrets appear in the workflow files. Check before committing (`grep` for secrets) |
| Separate secrets | Separate secrets for each direction (`N8N_INBOUND_SECRET`, `CONVEX_INBOUND_SECRET`) so one leak doesn't compromise both |
| Least privilege | HTTP endpoints expose only due reminders, the reminder write-back and error reports, with nothing generic. Write-backs accept only whitelisted fields (no mass assignment) |
| Exposure | Local tunnel exposes only `/webhook/*`, never the n8n editor; Quick Tunnel URLs are public and change on restart |
| n8n hardening | Pinned image version, external task runner (`n8nio/runners`), explicit `N8N_ENCRYPTION_KEY`, owner account with MFA |

### 7.5 Reliability
- **Idempotency:** deliveries are deduped by the signed `webhook-id`; reminders by `reminderKey`. Retries are no-ops; a conflicting retry gets `422`.
- **Retries:** "Retry On Fail" on n8n HTTP and send nodes, plus the Convex outbox loop (claim → send → record outcome, full-jitter backoff, sweep cron). Only `408/429/5xx` and network errors are retried.
- **Visibility:** the error workflow alerts on failure; failed outbox rows (dead letters) and `reminder_failed` events are shown in the admin view and on the loan timeline.
- **Decoupling:** user mutations never wait on n8n. Webhooks go out through the scheduler, so an n8n outage doesn't break the app.

---

## 8. Repository structure (proposed)

```
lendloop/
├── app/                                  # Next.js routes (thin: wire VM → View)
│   ├── layout.tsx                        # ClerkProvider + ConvexProviderWithClerk + <Suspense>
│   ├── page.tsx                          # public landing (static hero + Suspense-wrapped fetchQuery)
│   └── (app)/
│       ├── layout.tsx                    # await auth.protect()
│       ├── loading.tsx                   # Suspense fallback (each page also gets one)
│       ├── tools/page.tsx                # all tools, filter by category
│       ├── listings/page.tsx             # my listings
│       ├── requests/page.tsx             # my requests
│       ├── incoming/page.tsx             # incoming requests
│       └── admin/page.tsx                # admin panel
├── features/                             # MVVM, organised by feature
│   ├── tools/
│   │   ├── viewmodels/                   # useToolsVM, useMyListingsVM, useToolFormVM
│   │   ├── views/                        # ToolsView, ToolCard, ToolForm
│   │   └── model/                        # formatters, category labels
│   ├── loans/
│   │   ├── viewmodels/                   # useIncomingRequestsVM, useMyRequestsVM, useRequestLoanVM
│   │   ├── views/                        # IncomingRequestsView, LoanRow, ActivityTimeline
│   │   └── model/                        # status badges, "Reminder sent 2 days ago"
│   └── admin/ ...
├── components/ui/                        # Button, Badge, Card, EmptyState, Dialog
├── proxy.ts                              # bare clerkMiddleware() (Next 16 name for middleware)
├── convex/
│   ├── schema.ts
│   ├── auth.config.ts                    # Clerk JWT issuer
│   ├── domain/                           # pure TS, zero Convex imports
│   │   ├── loan.ts                       # Loan, assertTransition, isOverdue
│   │   ├── tool.ts                       # Tool, isAvailable
│   │   ├── user.ts                       # Role, Actor, canEditTool, canDecide…
│   │   ├── dateRange.ts                  # value object: order + overlaps()
│   │   └── errors.ts                     # DomainError, Forbidden, NotFound
│   ├── application/                      # use cases + ports
│   │   ├── ports.ts                      # ToolRepo, LoanRepo, UserRepo, AutomationRepo, EventPublisher, Clock
│   │   ├── tools/                        # createTool, updateTool, deleteTool, removeToolAsAdmin
│   │   ├── loans/                        # requestLoan, decideLoan, markReturned, cancelLoan
│   │   ├── users/                        # syncUser, setTrustedLender
│   │   └── automation/                   # listOverdue, recordReminder (idempotent)
│   ├── infrastructure/
│   │   ├── repos/                        # convexToolRepo, convexLoanRepo, …
│   │   ├── events/outboxPublisher.ts     # EventPublisher → outbox table
│   │   ├── n8n/webhookClient.ts          # minimal payload + HMAC sign + fetch
│   │   ├── crypto/hmac.ts                # sign / constant-time verify
│   │   └── clock.ts
│   ├── presentation/                     # the only files exporting Convex functions
│   │   ├── tools.ts  loans.ts  users.ts  admin.ts
│   │   ├── outbox.ts                     # internal action: deliverEvent (retry/backoff)
│   │   ├── automation.ts                 # internal mutations used by http.ts
│   │   ├── mappers.ts                    # entity → DTO
│   │   └── _builders.ts                  # publicQuery / authed* / admin* / internal* (only raw-builder user)
│   ├── lib/container.ts                  # makeDeps(ctx): composition root
│   ├── crons.ts                          # outbox sweep (re-dispatch due/expired rows)
│   └── http.ts                           # /api/due-reminders, /api/reminder-status, /api/automation-error
├── tests/
│   ├── domain/  application/             # Vitest, in-memory fake repos
│   └── convex/                           # convex-test: RBAC, HTTP + HMAC, idempotency
├── n8n/
│   ├── docker-compose.yml
│   └── workflows/
│       ├── request-notification.json
│       ├── overdue-reminders.json
│       └── error-handler.json
├── .env.example
├── README.md
└── PLAN.md
```

---

## 9. Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Next.js | Clerk frontend |
| `CLERK_SECRET_KEY` | Next.js | Clerk server/middleware |
| `NEXT_PUBLIC_CONVEX_URL` | Next.js | Convex client |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex env | Validates Clerk JWTs |
| `N8N_WEBHOOK_URL` | Convex env | Where loan events are sent |
| `N8N_INBOUND_SECRET` | Convex env + n8n Crypto credential | Signs Convex → n8n (`whsec_…`; may hold two values during rotation) |
| `CONVEX_INBOUND_SECRET` | Convex env + n8n Crypto credential | Signs n8n → Convex (`whsec_…`) |
| Convex site URL | n8n HTTP Request nodes | Base URL of the Convex HTTP actions (`…convex.site`; not secret, not an env var since n8n blocks `$env`) |
| `N8N_VERSION`, `N8N_ENCRYPTION_KEY`, `N8N_RUNNERS_AUTH_TOKEN`, `POSTGRES_*` | `n8n/.env` | n8n infrastructure (see `n8n/.env.example`) |
| `SMTP_*` / Slack / Discord webhook | n8n credentials | Notification channel (optional; mock is fine) |

---

## 10. Build order

1. **Scaffold:** Next.js + TypeScript + Tailwind; add Convex and Clerk; wire `ConvexProviderWithClerk`.
2. **Skeleton of the layers:** `schema.ts`, `domain/` entities, `application/ports.ts`, `makeDeps(ctx)`, `authed*` / `admin*` builders with `ctx.actor`, user sync on first sign-in.
3. **Tools slice:** domain, use cases, repo, controllers, then ViewModels and Views; public query; all-tools view with filter and availability.
4. **Loans slice:** request, approve, decline, mark returned; overlap and transition rules in the domain; unit tests; the three views.
5. **Admin:** remove any listing, all loans, Trusted Lender toggle (badge shown on listings).
6. **n8n setup:** `docker-compose.yml`, Crypto credentials, the Crypto → `timingSafeEqual` verification chain.
7. **Workflow A:** outbox publisher, `deliverEvent` (claim → sign → POST → record outcome), sweep cron, n8n verification and notification.
8. **Workflow B:** reminder cadence in the domain, `/api/due-reminders`, daily schedule, idempotent write-back.
9. **Error workflow** and retries; failure recording.
10. **Bonus:** automation activity timeline on each loan.
11. **Export workflows**, scrub them for secrets, commit.
12. **README** and production notes; test the end-to-end flow manually; push to GitHub.

---

## 11. Deliverables checklist

- [ ] GitHub repository with the app source (ready; push pending)
- [x] Exported n8n workflow JSON in `n8n/workflows/` (no secrets)
- [x] `docker-compose.yml` for n8n
- [x] `.env.example`
- [x] README covering:
  - [x] Local setup (Next.js, Convex, Clerk, n8n)
  - [x] Environment variables
  - [x] Architecture (with a diagram)
  - [x] Security and data-minimization decisions
  - [x] **"What I'd change for production"** section

### Notes for the production section
- Durable outbox/queue for webhooks with a dead-letter queue; alert on the DLQ.
- Secret rotation (support two active HMAC secrets at once); a secrets manager.
- n8n in queue mode with Postgres and Redis, HTTPS, basic auth/SSO, network allow-listing.
- A real email provider (Postmark/SES) with templates and unsubscribe/preferences.
- Clerk webhooks (Svix-verified) to keep users in sync, and roles managed through Clerk Organizations or an admin UI with an audit log.
- Rate limiting on mutations and HTTP endpoints; abuse and spam controls.
- Observability: structured logs, Sentry, n8n execution metrics, uptime checks.
- Tests: unit tests for the RBAC helpers, `convex-test` for mutations, E2E with Playwright, workflow contract tests.
- Data retention policy and GDPR delete/export; timezone-aware overdue calculation.
- CI/CD with preview deployments and separate Convex/n8n environments.

---

## 12. What's being evaluated (and how we address it)

| Criterion | How we show it |
|---|---|
| Code structure and clarity | Small Convex modules, shared auth helpers, typed validators, a clean route layout |
| Security-minded thinking | Server-side RBAC, HMAC both ways, replay protection, minimal payloads, no secrets in the repo |
| UX and practicality | Clear status badges, category filter, empty states, optimistic feedback, simple navigation |
| Integration design and reliability | Decoupled scheduler, retries, idempotency keys, error workflow, failures visible in the UI |
| Documentation and reasoning | README explains *why*, not just *how*; production notes |
