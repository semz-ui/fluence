# LendLoop — Delivery Phases

This file breaks the work in [`PLAN.md`](./PLAN.md) into phases that can be shipped one at a time. Each phase has a **goal**, a **task list**, and **exit criteria**: the phase isn't done until every exit criterion is met.

Section references like (§3.2) point to `PLAN.md`. Changes from the research report (`reports/LendLoop design and engineering principles.md`) are folded in below.

---

## Overview

| # | Phase | Goal | Size* |
|---|---|---|---|
| 0 | Foundations | Repo, tooling and all services running locally | S (2–3h) |
| 1 | Server core | Schema, domain, ports, auth, user sync | M (3–4h) |
| 2 | Tools slice | Listings end to end, plus the public page | M (3–4h) |
| 3 | Loans slice | Request → approve/decline → return | L (4–6h) |
| 4 | Admin and RBAC hardening | Admin powers, Trusted Lender, security tests | M (2–3h) |
| 5 | Integration backbone | Outbox with retry rules, Standard Webhooks signing, HTTP endpoints | M (3–4h) |
| 6 | n8n workflows | Workflows A, B and C, with retries | M (3–4h) |
| 7 | Activity and UX polish | Automation timeline (bonus), empty/error states | S (2–3h) |
| 8 | Docs and release | README, workflow export, production notes, final check | S (2–3h) |

\*Rough estimates for one developer. Total: about 25–35 hours.

### Dependencies

```
0 ──► 1 ──► 2 ──► 3 ──► 4 ──────────────► 7 ──► 8
            │     │                       ▲
            │     └──► 5 ──► 6 ───────────┘
            └─(public page can ship in 2)
```

Phase 5 can start once the loans domain (Phase 3) exists. Phases 4 and 5 can run in parallel.

### Scope priorities

| Must have (required by the brief) | Should have | Nice to have |
|---|---|---|
| Phases 0–6, the README and the workflow exports | Domain and RBAC tests, the ESLint layer rule | Activity timeline (bonus), Storybook, CI |

If time runs short, cut from the right-hand column first. **Never cut** server-side RBAC (the custom builders), signature verification, idempotent write-backs or the error workflow (§2: protect 2.1, 2.4, 2.5 and 2.7).

---

## Phase 0: Foundations

**Goal:** a clean repo where Next.js, Convex, Clerk and n8n all run locally with one set of documented commands.

**Tasks**
- [x] Initialize the git repo, `.gitignore` (including `.env*.local`) and a `main` branch
- [x] Scaffold Next.js (App Router, TypeScript strict, Tailwind, ESLint)
- [ ] `npx convex dev`: create the project and add `NEXT_PUBLIC_CONVEX_URL` *(needs your Convex login)*
- [x] Add `ClerkProvider` and `ConvexProviderWithClerk` to `app/layout.tsx`
- [ ] Create a Clerk app and activate its Convex integration *(needs your Clerk account)*
- [x] Add `convex/auth.config.ts` with the Clerk issuer
- [ ] Set `CLERK_JWT_ISSUER_DOMAIN` in the Convex env *(after `npx convex dev`)*
- [x] Add `proxy.ts` (Next.js 16 renamed `middleware.ts`)
- [x] Create the folder skeleton from §8 (empty `domain/`, `application/`, `infrastructure/`, `presentation/`, `features/`)
- [x] Add `n8n/docker-compose.yml` (n8n + Postgres, a volume, env-based config, `N8N_ENCRYPTION_KEY` from env)
- [x] Add `.env.example` with every variable from §9 (placeholders only)
- [x] Set up Vitest and add `test`, `lint` and `typecheck` scripts
- [x] Add an ESLint `no-restricted-imports` rule so `convex/domain` and `convex/application` can't import Convex (§3.6)
- [x] *(research follow-up)* `proxy.ts` reduced to a bare `clerkMiddleware()`; `app/(app)/layout.tsx` calls `await auth.protect()`; `app/(app)/loading.tsx`; root layout wraps children in `<Suspense>` (Cache Components)
- [x] *(research follow-up)* ESLint: raw Convex builders banned outside `convex/presentation/_builders.ts`; infrastructure ↛ presentation; Views can't import Convex or Clerk; no cross-feature imports; `no-floating-promises`; Convex plugin rules; `@clerk/next/require-auth-protection` (pinned 0.2.0)
- [x] *(research follow-up)* `convex/presentation/_builders.ts` with `publicQuery`, `authedQuery`, `authedMutation`, `internal*` (actor + admin builders come in Phase 1)
- [x] *(research follow-up)* n8n: image pinned to 3.7.8, external task runner (`n8nio/runners`), env access from nodes blocked, HMAC secrets moved to n8n Credentials, successful executions not stored

**Exit criteria**
- `npm run dev`, `npx convex dev` and `docker compose up` all start without errors
- Signing in through Clerk works, and a test query sees `ctx.auth.getUserIdentity()`
- No secrets in git (`git grep -i secret` shows only `.env.example` placeholders)

---

## Phase 1: Server core

**Goal:** the Clean Architecture skeleton, with identity and roles enforced from the first feature on.

**Tasks**
- [x] `convex/schema.ts`: the `users`, `tools`, `loans`, `automationEvents`, `outbox` and `processedWebhookEvents` tables, with indexes named after their fields (`by_owner_and_status`) (§6). Enum validators are generated from the domain constants, so schema and domain can't drift
- [x] Domain:
  - [x] `domain/errors.ts`: `DomainError`, `ForbiddenError`, `NotFoundError`, `ValidationError`
  - [x] `domain/user.ts`: `Role`, `Actor`, `isAdmin`, `canEditTool`, `canDecide`, `canMarkReturned`, `canViewLoan`
  - [x] `domain/dateRange.ts`: value object, `start <= end`, no past start dates, max 30 days, `overlaps()`; plus `domain/isoDate.ts` and branded IDs in `domain/ids.ts`
  - [x] `domain/loan.ts`: `LoanStatus`, the transition table, `assertTransition`, `isOverdue(loan, today)`, the reminder cadence (`reminderKindFor(loan, today)`: −1d, 0d, +3d, then escalate)
  - [x] `domain/tool.ts`: categories, conditions, `isAvailable(tool, loans, today)`
- [x] `application/ports.ts`: `ToolRepo`, `LoanRepo`, `UserRepo`, `AutomationRepo`, `EventPublisher`, `Clock`
- [x] `lib/container.ts`: `makeDeps(ctx)` (writers + clock) and `makeReadDeps(ctx)` (readers only, for queries)
- [x] Extend `presentation/_builders.ts`: `authed*` load `ctx.actor` (users row + role); `admin*`; `identity*` for sign-up; every builder maps domain errors to `ConvexError({ code, message, field })`
- [x] `application/users/syncUser`: upsert the user on first sign-in (default `role: "user"`), plus a `users.me` query
- [x] `internal` mutation to promote an admin: `npx convex run presentation/users:promoteToAdmin '{"email":"…"}'`
- [x] *(pulled forward from Phase 4)* `users.setTrustedLender` admin mutation, to test the admin builder
- [x] Replace the Phase 0 `session.whoami` smoke test with `users.me` (+ `UserSync` client component calling `users.store`)
- [x] Declare Convex env vars so the generated `env` object is typed (no `process.env` outside `auth.config.ts`). *Done in Phase 5 (`convex/convex.config.ts`)*
- [x] Unit tests (plain Vitest) for the transition table, `DateRange`, the reminder cadence and the permission functions

**Exit criteria**
- `convex/domain` has zero Convex imports, and the lint rule enforces it
- No exported Convex function is built from a raw builder (lint)
- Domain tests pass; every illegal transition throws
- A new sign-in creates exactly one `users` row with `role: "user"`

**Status:** done except the typed-env task. 73 tests pass (65 plain Vitest + 8 `convex-test` covering the identity, authed and admin builders). Verified against an anonymous local Convex backend; the real Clerk sign-in check needs your Clerk app.

---

## Phase 2: Tools slice

**Goal:** users can manage their own listings; everyone sees the public board.

**Server**
- [x] `infrastructure/repos/convexToolRepo.ts` (index-aware: `listByOwner`, `listListed(category?)` on `by_isListed_and_category`, reads bounded by `MAX_LIST`) + read-only `convexLoanRepo.ts` for availability
- [x] Use cases: `createTool`, `updateTool` (owner only), `deleteTool` (owner or admin; **soft delete** so loan history survives; blocked while an approved loan exists) + read side in `application/tools/queries.ts`
- [x] *(done in Phase 3)* `deleteTool` declines pending requests on the tool in the same transaction
- [x] Controllers in `presentation/tools.ts`:
  - [x] `listPublic` (`publicQuery`): returns only `{ name, category }` for tools available on the `today` argument
  - [x] `listAll`: auth; category filter, availability status, Trusted Lender badge
  - [x] `listMine`, `getForEdit`, `create`, `update`, `remove`
- [x] `presentation/mappers.ts`: `toPublicToolDTO`, `toToolDTO`, `toEditableToolDTO`

**UI (MVVM)**
- [x] `components/ui/`: Button, Tag (status badge), Card, EmptyState, Dialog (native `<dialog>`), TextField / TextArea / Select; design tokens in `app/globals.css`
- [x] Public page `app/page.tsx`: static hero (name, tagline, "Sign in to lend or borrow") + public list via Suspense-wrapped `fetchQuery` (or `preloadQuery` → client VM if it should be live)
- [x] Each page under `app/(app)` calls `await auth.protect()` and has a `loading.tsx`; it renders a `"use client"` screen component that connects the ViewModel to the View
- [x] `useToolsVM` + `ToolsView` (category filter chips driven by the URL, availability badge, Trusted Lender badge with a one-line meaning)
- [x] Error boundary for the signed-in area (`app/(app)/error.tsx`, uses Next 16 `retry`); `lib/userError.ts` maps `ConvexError` codes → messages
- [x] `useMyListingsVM` + `MyListingsView` (delete confirmation dialog, polite status messages)
- [x] `useToolFormVM` + `ToolFormView` (create and edit, with validation messages)
- [x] App shell with navigation (Tools · My listings for now; My requests, Incoming and Admin are added as their screens ship), skip link, sticky header

**Exit criteria**
- Signed out: only names and categories are visible, and the network response contains no owner fields
- User A can't update or delete User B's tool, **even when calling the mutation from the console**
- Use-case tests with a fake repo cover create, edit and delete permissions

**Status:** done. 93 tests pass (16 new use-case tests, 9 new `convex-test` tests). Checked against the local Convex backend via the CLI: anonymous `listPublic` returns only `{ name, category }`; Bob deleting Alice's tool gets `FORBIDDEN`. **Not yet seen in a browser:** the app can't render until Clerk keys exist (README step 2).

---

## Phase 3: Loans slice

**Goal:** the full borrowing lifecycle, with the rules enforced in the domain.

**Server**
- [x] `convexLoanRepo` with index-shaped methods (`listByBorrowerAndStatus`, `listByOwnerAndStatus`, `listByToolAndStatus`, `listApprovedEndingBy`); no `.filter`
- [x] Use cases:
  - [x] `requestLoan`: signed in; not your own tool; valid `DateRange`; no overlap with an approved loan; no duplicate overlapping request from the same person; message ≤ 300 chars
  - [x] `decideLoan`: tool owner only; `pending → approved | declined`; on approve, re-check overlaps and auto-decline conflicting pending requests; can't approve dates that have passed
  - [x] `cancelLoan`: borrower only; `pending → cancelled`
  - [x] `markReturned`: tool owner (or admin); `approved → returned`
- [x] Every state change calls `events.publish(...)`. Implemented as the real **outbox writer** (`infrastructure/events/outboxPublisher.ts`) instead of a stub: rows are written in the same transaction and stay `pending` until Phase 5 delivers them
- [x] Controllers: `loans.request`, `decide`, `cancel`, `markAsReturned`, `listMine`, `listIncomingRequests`, plus `incomingPendingCount` (nav badge) and `bookedDates` (dates only, no people)
- [x] DTOs expose only what each side needs (`toLoanRowDTO`, domain rule `contactVisible`). Borrowers see the owner's contact details only once approved (§2.3)

**UI (MVVM)**
- [x] `useRequestLoanVM` + a request dialog (native date inputs bounded to today…+30 days, already-booked dates listed)
- [x] `useMyRequestsVM` + `MyRequestsView` (status badges, cancel, overdue highlight)
- [x] `useIncomingRequestsVM` + `IncomingRequestsView` (approve; decline and mark returned with an **undo toast**; pending state per row)
- [x] Availability on the tools list reflects approved loans in real time (Convex reactive queries)

**Exit criteria**
- The full flow works across two browser sessions (lender and borrower), with live updates
- Tests: no self-borrowing, no overlaps, illegal transitions rejected, non-owners can't decide
- A tool is "unavailable" only while an approved loan covers today

**Status:** done, except the two-browser check, which needs Clerk keys (README step 2). 127 tests pass (31 new: use cases, `convex-test` end-to-end with real indexes and builders, privacy, date display). Checked on the local backend via the CLI: request → waiting count 1 → borrower can't approve (`FORBIDDEN`) → owner approves → borrower sees the owner's email → 2 outbox rows.

**Decisions made in this phase**
- Undo for decline and mark returned holds the action on the client for 6 s and only then calls the server (`lib/useDeferredActions.ts`). No compensating writes, and n8n is never told about an action that was undone. Leaving the page sends whatever is still waiting.
- Admins can mark returned (dispute resolution) but can't approve or decline on someone's behalf.
- Deleting a tool declines its pending requests in the same transaction (the Phase 2 follow-up).

---

## Phase 4: Admin and RBAC hardening

**Goal:** admin capabilities, and proof that access control holds.

**Tasks**
- [x] Use cases (`application/admin/`): `removeToolAsAdmin`, `adminListLoans` (filter by status or overdue), `adminListTools`, `adminListUsers`, `adminListFailedDeliveries`, `retryDelivery`; plus `setTrustedLender`. Each authorizes in the domain (`canModerate`, `canViewAllLoans`) as well as in the builder
- [x] Controllers in `presentation/admin.ts`, all built with `adminQuery` / `adminMutation`
- [x] `useAdminVM` + `AdminView`: tools table (remove), loans table (filter by status/overdue), users (Trusted Lender toggle), **failed deliveries** (dead-letter outbox rows, with retry)
- [x] Admin nav link shown only when `me.role === "admin"` (UX only)
- [x] `convex-test` suite covering each role and action (`tests/convex/rbac.test.ts`):
  - [x] anonymous → every protected function rejects
  - [x] user → can't touch others' tools or loans, can't call admin functions
  - [x] admin → can remove any listing, view all loans, set Trusted Lender
- [x] Review every exported function: check its arguments are validated and the right `require*` runs first

**Exit criteria**
- The RBAC matrix in §5 is covered by automated tests, all passing
- The only `publicQuery` is `tools.listPublic`; everything else uses `authed*`, `admin*` or `internal*`

**Status:** done. 210 tests pass. How access control is proven:
- `tests/convex/rbac.test.ts` lists **every** public function with its access level and valid arguments, and fails if a function is added without a row. It then runs each one as anonymous (`UNAUTHENTICATED`), signed in but not synced (`USER_NOT_SYNCED`), a regular user on admin functions (`FORBIDDEN`), users on other people's tools and loans (`FORBIDDEN`), and an admin (allowed).
- An ESLint rule allows `publicQuery` only in `presentation/tools.ts`.
- The admin page returns 404 for non-admins (server-side check through `fetchQuery(users.me)` with the Clerk token). That's UX; the Convex check protects the data.
- Checked on the local backend: a non-admin gets `FORBIDDEN`, a client can't even see `promoteToAdmin` (internal), the operator promotes from the CLI, and the new admin sees all loans and marks a Trusted Lender, which shows up on the borrower's board.

**Decisions made in this phase**
- Admins see names in the loans table, not emails (least privilege). The People tab shows email so two people with the same name can be told apart.
- Admin removal reuses the owner's delete rules: blocked while a tool is lent out (mark it returned first), pending requests declined, soft delete.
- Admins can't approve or decline for an owner (tested).
- `users.setTrustedLender` moved to `admin.setTrustedLender`.
- Retrying a failed delivery keeps its `eventId`, so n8n's dedupe still holds. The row is re-queued now; Phase 5's sweep sends it.

---

## Phase 5: Integration backbone (Convex side)

**Goal:** reliable, signed, minimal communication with n8n, testable before n8n exists.

**Tasks**
- [x] `infrastructure/crypto/webhookSignature.ts` ([Standard Webhooks](https://www.standardwebhooks.com/)):
  - [x] Sign `id.timestamp.rawBody` with HMAC-SHA256 (`crypto.subtle`; `whsec_` base64 secrets) → `webhook-signature: v1,<base64>`
  - [x] Verify against **every** signature in the header (rotation), constant-time compare, ±5-minute timestamp window
- [x] `infrastructure/events/outboxPublisher.ts`: write the outbox row (with `version`) in the **same transaction**, then `scheduler.runAfter(0, deliverEvent)`
- [x] `presentation/outbox.ts` → `deliverEvent` internal action (scheduled actions run at most once, so this owns retries):
  - [x] **Claim** via internal mutation: `pending → delivering`, `leaseUntil = now + 60s`; skip if already claimed
  - [x] Build a minimal, versioned `LoanEventPayload` (`v: 1`) (§7.1)
  - [x] **Sign at send time** (fresh timestamp per attempt), POST to `N8N_WEBHOOK_URL` with a 15–30 s timeout
  - [x] Record the outcome in **one** internal mutation:
    - 2xx → `delivered` + `notification_sent` event
    - 408 / 429 / 5xx / network error → `pending`, `attempts++`, full-jitter backoff (honour `Retry-After`); after N attempts → `failed`
    - 3xx / other 4xx → `failed` immediately; 410 → `failed` with "endpoint gone" (there's a single endpoint, so "disable" means the failure tells the admin to fix `N8N_WEBHOOK_URL`)
- [x] `convex/crons.ts`: sweep every minute; re-dispatch `pending` rows past `nextAttemptAt` and `delivering` rows past `leaseUntil`
- [x] `convex/http.ts` (verify signature → validate whitelisted fields → one internal mutation):
  - [x] `POST /api/due-reminders`: return reminders due today per the cadence, each with `reminderKey`
  - [x] `POST /api/reminder-status`: record by `reminderKey`; same body → 200 no-op, different body → 422
  - [x] `POST /api/automation-error`: record the failure for visibility
  - [x] Dedupe inbound `webhook-id` in `processedWebhookEvents` (replay → 2xx no-op), kept ≥ retry horizon
  - [x] Status codes: 401 bad signature, 400 bad payload, 422 key conflict, 200 otherwise; no internal details in errors
- [x] Set secrets (done on the local deployment; README step 5 for yours): `npx convex env set N8N_INBOUND_SECRET whsec_…` / `CONVEX_INBOUND_SECRET whsec_…`
- [ ] *(Production alternative, documented only; for Phase 8 README)* Convex Workpool component for retries with backoff
- [x] Tests (convex-test, fake timers, stubbed `fetch`): tampered body or `webhook-id` → 401; stale timestamp → 401; rotated secret accepted; retry after 5 min still verifies; 500 → retried; 400 → `failed`; same `reminderKey` twice → one record; same key + different body → 422

**Exit criteria**
- With n8n stopped, user actions still succeed, and outbox rows retry with backoff and then end up `failed` (visible to admins)
- A signed `curl` works; unsigned or tampered requests return 401
- Calling `reminder-status` twice with the same key creates exactly one `automationEvents` row

**Status:** done. 273 tests pass (68 new). All three exit criteria were also checked on the local backend:
- With no n8n configured, the two Phase 3 events retried with growing backoff (attempts 4 and 5, "Not configured").
- A new loan request was delivered to a stand-in n8n on localhost, which verified the signature: recipient = the owner, payload = the 12 planned fields only.
- `scripts/signed-post.mjs`: signed → 200; `--tamper`, `--stale` and unsigned curl → 401.
- `reminder-status` with the same key twice → one row; a different body → 422.

**Decisions made in this phase**
- Typed env: `convex/convex.config.ts` declares every variable (closes the Phase 1 leftover). The n8n ones are optional so the app runs before n8n exists.
- Retries: 8 attempts, full jitter from 30 s up to 1 h, `Retry-After` honoured. Missing config counts as retryable, so setting the URL later recovers without admin action.
- Retries are scheduled precisely with `runAt`; the 1-minute sweep is only the safety net (expired leases, lost schedules).
- The payload is built at claim time from current data, so a retry never sends stale names.
- A `failed` reminder status can be upgraded to `sent` (n8n's retry succeeded); anything else that differs is a 422.
- `/api/due-reminders` skips reminders already recorded as sent today, so re-running the n8n workflow doesn't double-send. The lender gets one escalation the day after the borrower's last reminder.
- Inbound webhook-ids are kept 7 days (daily prune cron).
- `signedHttpAction` lives in `_builders.ts`, and `httpAction` joined the lint-banned raw builders, so no endpoint can skip verification.

---

## Phase 6: n8n workflows

**Goal:** the three workflows running, signed both ways, with no silent failures.

**Setup**
- [x] n8n **Crypto credentials** `LendLoop Inbound Secret` and `Convex Inbound Secret` (+ SMTP/Slack/Discord, or a mock). Secrets never go in `$env` (blocked) or node parameters
- [x] Convex site URL set in the HTTP Request nodes (not secret)
- [ ] Owner account with MFA (you create it on first visit to the editor); tunnel exposes only `/webhook/*` (needed only for a cloud Convex deployment)

**Workflow A: request notification**
- [x] Webhook node: Raw Body on, Respond **"Using Respond to Webhook node"** (never "Only Run If": it answers 200 on failure)
- [x] Crypto node: HMAC-SHA256 of `id.timestamp.body` using the credential
- [x] Code node (runner, `crypto` builtin): `timingSafeEqual` against each `v1` signature + timestamp window; never sees the secret
- [x] IF invalid → Respond 401 and stop
- [x] Verify how to get the exact raw body as a UTF-8 string in n8n 3.7; fallback: also include `id` and `ts` inside the body
- [x] Switch on `type` (`loan.requested`, `loan.approved`, `loan.declined`, `loan.returned`, `loan.cancelled`)
- [x] Send the notification to the right recipient (email/Slack/Discord/mock log)
- [x] Respond 200; enable Retry On Fail on the send nodes
- [x] Workflow setting: don't save successful executions (no names/emails kept in n8n)

**Workflow B: due-date reminders**
- [x] Schedule Trigger (daily 09:00, timezone set explicitly)
- [x] Crypto node signs the request → HTTP POST `/api/due-reminders` (Convex applies the −1d / 0d / +3d cadence)
- [x] Loop over the items → send a reminder → sign → POST `/api/reminder-status` with the returned `reminderKey` and `sent|failed`
- [x] Retry On Fail (3 tries with a wait) on the HTTP and send nodes; "continue on fail" for each item so one bad item doesn't stop the batch

**Workflow C: error handler**
- [x] Error Trigger → format the workflow, execution ID, failing node and message
- [x] Alert to a channel or mock log, plus a signed POST to `/api/automation-error` (IDs and messages only, no PII)
- [x] Set it as the Error Workflow in the settings of A and B

**Exit criteria**
- Creating or deciding a request in the app produces a notification within seconds
- Running B manually twice on the same day sends reminders but **does not** duplicate records
- A loan 4+ days overdue gets no further borrower emails; it shows as flagged for the lender and admin
- Breaking a node on purpose (bad URL) triggers workflow C and records the failure in Convex
- A request with a bad signature to A is rejected with 401

**Status:** done, apart from the owner account with MFA, which you create. All five exit criteria were checked on the local stack (Convex local backend, n8n 3.7.8 in Docker, Mailpit):
- Bob requested the tent and Alice approved it: both emails were in Mailpit **2 s** later, the request going to Alice and the approval to Bob.
- Workflow B was run twice: the first run sent 3 reminders (due tomorrow, 3 days overdue, and a 4-day escalation to the lender) and recorded 3 `reminder_sent` rows. The second run got 0 reminders back and sent nothing.
- A loan 10 days overdue got nothing. One 4 days overdue sent only the escalation, to the lender.
- With Mailpit stopped, A failed at **Send notification**. C recorded the error in Convex (`LendLoop A · Loan notifications › Send notification: …`), and the outbox kept the event `pending` (HTTP 500). After Mailpit restarted, the retry delivered it within about 10 s with no admin action.
- A bad signature and a stale timestamp to A both got 401. A resent `webhook-id` got 200 `skipped: already delivered`, with no second email.
- Also checked: an event that had been dead-lettered in Phase 3 was retried from the admin action and delivered.
- `npm run n8n:export` reported no secrets, and none of the 4 secret values appear anywhere in the repo.

**Decisions made in this phase**
- **Key format.** n8n's Crypto node uses the credential *text* as the HMAC key, so the n8n credential holds 64 hex characters and Convex holds `whsec_` + base64 of that text. The bytes are identical and the Convex side is still Standard Webhooks. `scripts/new-webhook-secret.mjs` prints both forms.
- **Raw body.** The Webhook node's `rawBody` option keeps the exact bytes as binary. The Code node reads them with `helpers.getBinaryDataBuffer`, so the signature is checked over the bytes Convex sent, never re-serialized JSON. The planned fallback (copying `id`/`ts` into the body) wasn't needed.
- **One Code node instead of a Switch.** A single Code node composes the message for each event type: a map from type to subject and text, with unknown types acknowledged and skipped. That's one place to read instead of five branches.
- **Email via Mailpit** stands in for SMTP, Slack or Discord locally. In production, only the SMTP credential changes.
- **Duplicate protection in A.** Workflow static data remembers delivered `webhook-id`s for 2 days. Convex resends only if n8n's 200 is lost, so this stops that case from producing a second email.
- **B's failure policy.** Each item continues on error, so one bad email doesn't block the others. A final node fails the run if any write-back failed, so C still raises the alert.
- **The CLI needs a Manual Trigger.** `n8n execute` only starts from one, so B has one alongside the schedule.
- **Postgres 17.** n8n 3.x warns that Postgres 16 has compatibility support only. The local volume was recreated.
- **Scripts.** `npm run n8n:import` sends credentials over stdin, so nothing is written on the host, and deletes the temporary file in the container. `npm run n8n:export` strips instance-specific fields and fails on anything that looks like a secret.
- **Demo-only mutation.** `presentation/dev:shiftLoanDates` (internal) backdates a loan so reminders can be demonstrated.

---

## Phase 7: Activity and UX polish

**Goal:** make the automation visible and the app pleasant to use.

**Tasks**
- [x] `loans.activity` query → `ActivityTimeline` view on each loan ("Reminder sent 2 days ago", "Owner notified", "Reminder failed")
- [x] Shared formatter `formatRelative` in `features/loans/model`
- [x] Empty states that explain and offer an action; skeletons only for full-page loads; GOV.UK-style error messages (specific, reuse the field label, never clear fields)
- [x] Confirmation dialogs **only** for irreversible actions (delete listing, admin remove), with buttons named after the outcome and focus on the least destructive option
- [x] Undo toasts for decline, cancel and mark returned
- [x] Status tags (GOV.UK style): colour + text, same colour everywhere; Declined grey; only Overdue is loud, worded around the item and date
- [x] One `aria-live` region for status messages; targets ≥ 24×24 px; focus not hidden behind sticky header; dialogs return focus to the trigger
- [ ] Responsive layout check (mobile width); keyboard and focus check on forms and dialogs (needs a browser, so it waits for the Clerk keys)
- [x] Seed script with demo users, tools and an overdue loan, for reviewers

**Exit criteria**
- A reviewer can run the seed, sign in and see every feature, including an overdue loan with its reminder history
- No screen shows a blank state without an explanation

**Status:** done, except the browser check, which needs Clerk keys. 297 tests pass (24 new). Checked on the local backend:
- `dev:seed` for a reviewer created the neighbors, 9 tools and 9 loans. Running it again changed nothing.
- `loans.activity` on the seeded overdue loan returned the full story: requested → owner emailed → approved → borrower emailed → reminders for due tomorrow, due today and overdue → escalation to the owner.
- After seeding, `/api/due-reminders` returned only the one reminder deliberately left for n8n (the drill due tomorrow). No reminder the seed recorded was sent again.

**Decisions made in this phase**
- **One timeline.** It merges what people did (status timestamps) with what the automation did (automation events), oldest first. It's built server-side in `application/loans/activity.ts`, and the wording per side ("you" for whoever is reading) lives in `features/loans/model/activity.ts`.
- **Data minimization.** Entries carry a type, a time and *who it was for*. They never carry an email address or error text: a failed email shows as "delayed, retrying automatically", and the error itself is on the admin screen. Automation errors appear on the timeline for admins only. A bystander gets `FORBIDDEN`, which is in the RBAC matrix.
- **Reminder names.** Each reminder is named from its day relative to the loan's end date (−1, 0, +3; +4 is the escalation to the lender), so no new field was needed in the reminder write-back.
- **Loaded on demand.** **Activity** is a native `<details>` on each loan row. Its query runs only once it's opened, then stays live. Screens pass it in as a slot, so views still don't fetch data.
- **Undo for cancel.** Cancelling a request now gets the same 6-second undo as decline and mark returned; nothing reaches the server or n8n until the window closes.
- **One live region.** `lib/announce.tsx` puts a single polite region in the AppShell. Success notices (`useNotice`) and undo toasts are announced through it, and errors keep `role="alert"`. The four separate `aria-live` elements are gone.
- **Admin empty tables** now explain themselves: "No loans match this filter. Try another status above." instead of "Nothing here."
- **Seed.** The demo data is an internal mutation (`presentation/dev:seed`) that writes history exactly as the system would (reminder keys and notification rows), so n8n treats seeded reminders as already sent. It needs the reviewer to sign in once, because Clerk creates users.
- **Already in place from Phases 2–4, re-checked:** confirm dialogs only for irreversible actions (delete a listing, admin remove), with focus on the safe option; status tags with text plus color; `scroll-padding-top` for the sticky header; targets of at least 32 px.

---

## Phase 8: Docs and release

**Goal:** a repo a reviewer can clone, run and understand in under 15 minutes.

**Tasks**
- [x] Export workflows A, B and C to `n8n/workflows/*.json`
- [x] Scan the exports for secrets (`grep -iE 'secret|password|token|apikey'`, or `gitleaks`); credentials referenced by name only
- [x] README:
  - [ ] Overview ✓ and screenshots (screenshots need a browser, so they wait for the Clerk keys)
  - [x] Local setup step by step (Clerk, Convex, n8n with Docker, importing workflows, creating credentials, seeding)
  - [x] Environment variables table
  - [x] Architecture (diagram from §3.1, layers, MVVM, outbox)
  - [x] **Decisions** ("Chose X over Y because Z")
  - [x] Security and data minimization (RBAC, HMAC, replay protection, payload fields and why)
  - [x] Reliability (idempotency, retries, error workflow)
  - [x] **What I'd change for production** (§11 notes)
- [x] Final pass: `lint`, `typecheck` and `test` green on a fresh copy of exactly the files git would commit (`npm ci` + `npm run check`). Sign-in through Clerk still needs your keys
- [ ] Push to GitHub (waiting for your go-ahead). Checked: none of the 177 files to be committed contains `.env.local`, `n8n/.env`, `.convex/` or any secret value

**Exit criteria**
- A fresh clone with only the README gives a working app and workflows
- Every deliverable in §11 is checked off

**Status:** done, except screenshots and the push, which wait for Clerk keys and your go-ahead.
- README rewritten:
  - what it does;
  - setup: a local Convex backend is the recommended path for a review, so n8n needs no tunnel;
  - environment variables table;
  - architecture diagram, layers, MVVM, the outbox flow and a repository map;
  - a decisions table;
  - security and data minimization, with a table of exactly which fields each system sees;
  - a reliability table, failure by failure;
  - testing;
  - what I'd change for production.
- Fresh-copy check: the 177 files git would commit, then `npm ci`, then `npm run check`: 297 tests pass.
- Secret scan over those files: none of the 4 local secret values appear. The only pattern hits are the Standard Webhooks spec's public test vector (labeled in the test) and the SHA-256 of "abc".
- Fixes found during the pass:
  - `.convex/` (local backend data) wasn't git-ignored; it is now.
  - `.env.example` and `n8n/.env.example` still described the old way of generating secrets.
  - The README's first retry-window figure was wrong; it's corrected to "at most about an hour".

**Post-release fix: `UNAUTHENTICATED` after the first real Clerk sign-in.**
- **Cause:** the local Convex deployment still had the Phase 1 placeholder issuer. It's now set to the Clerk Frontend API URL, which matches Clerk's OpenID configuration.
- **Hardening:** the signed-in screens rendered and queried before Convex had accepted the token and before the user row existed. `components/providers/ConvexAuthGate.tsx` now holds them back until both are true, using `lib/authGate.ts` (unit-tested). If the token is rejected, the page explains what to check instead of throwing. README has a Troubleshooting section. 302 tests pass.

**Post-release fix: `/admin` crashed with "No JWT template exists with name: convex".** Clerk's native Convex integration puts `aud: "convex"` on the normal session token and creates no template. The browser provider already handled that; the admin page's server-side role check didn't. `lib/convexServerToken.ts` (unit-tested) now fetches the token the same way on the server and returns nothing instead of throwing. README adds the Clerk session-token claims (`email`, `name`) that user rows need, plus two Troubleshooting rows.
