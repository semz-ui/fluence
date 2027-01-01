# LendLoop

> Borrow what you need. Lend what you don't.

LendLoop is a neighborhood tool-lending board. Neighbors list tools, ask to borrow them for a date range, and approve, decline or mark them returned. n8n sends the emails: a notification when something changes, and a short run of due-date reminders that stops before it turns into nagging.

**Stack:** Next.js 16 (App Router) · Clerk 7 · Convex · n8n 3.7 · TypeScript · Tailwind 4

| | |
|---|---|
| Plan and principles | [`PLAN.md`](./PLAN.md) |
| Delivery log (phases, decisions, what was verified) | [`PHASES.md`](./PHASES.md) |
| Design and engineering research behind the choices | [`reports/LendLoop design and engineering principles.md`](./reports/LendLoop%20design%20and%20engineering%20principles.md) |
| n8n workflows (exported, no secrets) | [`n8n/workflows/`](./n8n/workflows) |

## Contents

1. [What it does](#what-it-does)
2. [Local setup](#prerequisites)
3. [Troubleshooting](#troubleshooting)
4. [Environment variables](#environment-variables)
5. [Architecture](#architecture)
6. [Decisions](#decisions)
7. [Security and data minimization](#security-and-data-minimization)
8. [Reliability](#reliability)
9. [Testing](#testing)
10. [What I'd change for production](#what-id-change-for-production)
11. [Scripts](#scripts)

## What it does

| Screen | Who | What |
|---|---|---|
| `/` | anyone | The public tool list: names and categories only, no owners and no contact details |
| **Tools** | signed in | Every listed tool, filterable by category, with availability and a Trusted Lender badge. **Request to borrow** picks dates and shows the days already booked |
| **My listings** | owner | Create, edit and delete your tools. Deleting declines any pending requests |
| **My requests** | borrower | Your requests: borrowing now, waiting for an answer, past. Cancel (with undo) |
| **Incoming** | owner | Requests for your tools: approve, decline (with undo), mark returned (with undo). The nav shows a count of requests waiting |
| **Activity** on each loan | the two people, admins | A timeline of who did what and what the automation did: "Email sent to you about the new request", "Reminder sent to the borrower: due back tomorrow", "You were asked to follow up personally" |
| **Admin** | admin | Every listing (remove any), every loan (filter by status or overdue), people (Trusted Lender toggle), and failed deliveries to n8n with a Retry button |

**Contact details are shared only while a loan is approved.** That's when the two people need to arrange the handover; before and after, each sees only the other's name.

**Automation (n8n):**

- **A · Loan notifications.** Every request, approval, decline, cancellation and return emails the one person who needs to know.
- **B · Due-date reminders**, daily at 09:00 UTC. The borrower is reminded the day before the due date, on the day, and once 3 days after. On day 4 the lender is asked to follow up personally, and the reminders stop.
- **C · Error handler.** Any failure in A or B alerts ops and is recorded in Convex.

## Prerequisites

- Node.js 22+
- Docker (for n8n)
- A free [Convex](https://convex.dev) account and a [Clerk](https://clerk.com) account

## Local setup

### 1. Install

```bash
npm install
cp .env.example .env.local
```

### 2. Clerk

1. Create an application in the Clerk dashboard.
2. Copy the publishable key and secret key into `.env.local`.
3. In Clerk, open **Integrations → Convex** and activate it. Copy the **Frontend API URL** it shows (e.g. `https://xyz.clerk.accounts.dev`). That URL is your JWT issuer.

   Both parts matter. The integration makes Clerk's tokens carry `aud: "convex"`, which `convex/auth.config.ts` requires. Newer Clerk instances add it to the normal session token, and older ones create a JWT template named `convex`; the app handles both, in the browser and on the server. The issuer URL must be set on the Convex deployment the app uses (step 3), or every query fails with `UNAUTHENTICATED` even though you're signed in.
4. In Clerk, open **Sessions → Customize session token** and add:

   ```json
   {
     "email": "{{user.primary_email_address}}",
     "name": "{{user.full_name}}"
   }
   ```

   Clerk's default session token carries only the user ID. Without these claims your `users` row has no email, so admin promotion and seeding by email can't find you, and reminder emails have no address. If you add them later, sign out and back in: the row is refreshed on every sign-in.

### 3. Convex

**Recommended for a review: a local backend.** It needs no Convex account, and n8n in Docker can reach it with no tunnel.

```bash
npx convex dev            # choose "Start without an account (run Convex locally)"
                          # leave it running: it runs the backend, syncs convex/ and writes
                          # CONVEX_DEPLOYMENT + NEXT_PUBLIC_CONVEX_URL (http://127.0.0.1:3210) to .env.local
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://xyz.clerk.accounts.dev   # from step 2
```

A cloud deployment works the same way: run `npx convex login` first. Its HTTP endpoints live at `https://<deployment>.convex.site`, and it needs a tunnel to reach n8n (see **n8n tunnel** below).

### 4. Next.js

```bash
npm run dev               # http://localhost:3000
```

Open http://localhost:3000. Signed out, you see the public tool list (names and categories only). Sign in and you land on **Tools**. Your `users` row is created on first sign-in, after Convex has verified the Clerk JWT.

To make yourself an admin (an operator action, never possible from the app):

```bash
npx convex run presentation/users:promoteToAdmin '{"email":"you@example.com"}'
```

Keep the single quotes around the JSON and the double quotes inside it; otherwise the shell strips them and the CLI reports `Failed to parse arguments as JSON`. You can also run the function from the Convex dashboard (`npx convex dashboard` → **Functions**).

### 5. Demo data

Sign in once so your user exists, then:

```bash
npx convex run presentation/dev:seed '{"email":"you@example.com","makeAdmin":true}'
```

This adds three neighbors (Priya, who is a Trusted Lender, Marco and Jun) and their tools. For you, it adds:

- three listings;
- a request waiting for your answer;
- a tool you lent that is 6 days overdue, with its full reminder history. Open **Activity** on that loan in **Incoming**;
- a drill you're borrowing, due back tomorrow;
- one pending, one declined and one returned request of your own.

With `makeAdmin` you're also an admin, so the Admin screen has data on every tab. Running the seed again is safe. It's an internal function, so only the CLI or the Convex dashboard can run it, never the app.

### 6. n8n

```bash
cp n8n/.env.example n8n/.env      # fill in values; generate each with: openssl rand -hex 32
npm run n8n:up                    # n8n 3.7.8 + Postgres 17 + task runner + Mailpit
```

- n8n editor: http://localhost:5678. Create the owner account and turn on MFA.
- Mailpit: http://localhost:8025. It's a local mail catcher; every email the workflows send lands here.

**1. Secrets.** Generate one secret per direction:

```bash
node scripts/new-webhook-secret.mjs N8N_INBOUND_SECRET      # Convex → n8n (loan events)
node scripts/new-webhook-secret.mjs CONVEX_INBOUND_SECRET   # n8n → Convex (reminders, status, errors)
```

Each command prints two forms of the **same key**:

- the n8n credential value: 64 hex characters;
- a `npx convex env set …` line with the `whsec_` form. Run that line.

Why two forms? n8n's Crypto node uses the credential text itself as the HMAC key. The `whsec_` value is the Standard Webhooks form, which is base64 of that same text. Both sides end up with the same key bytes.

**2. Credentials and workflows.** Import them with one command:

```bash
LENDLOOP_INBOUND_HEX=<hex for N8N_INBOUND_SECRET> \
CONVEX_INBOUND_HEX=<hex for CONVEX_INBOUND_SECRET> npm run n8n:import
```

This creates three n8n Credentials:

- `LendLoop Inbound Secret` and `Convex Inbound Secret` (both of type Crypto);
- `Mailpit (local SMTP)`.

It then imports and publishes the three workflows from `n8n/workflows/`. The secrets reach the container over stdin, and the temporary file inside it is deleted straight after the import. You can also create the credentials by hand in **Credentials → New**: use the same names, then re-select them in each workflow's nodes.

Secrets live only in n8n Credentials, which are encrypted at rest with `N8N_ENCRYPTION_KEY`. They never go in `$env` (blocked, so a workflow can't read the database password) or in node parameters. Exported workflows reference credentials by id and name only.

**3. Point Convex at n8n.**

```bash
npx convex env set N8N_WEBHOOK_URL http://127.0.0.1:5678/webhook/loan-event   # local Convex backend
```

A cloud Convex deployment can't reach `localhost`; see **n8n tunnel** below.

In the other direction, workflows B and C call Convex at `http://host.docker.internal:3211`, the local backend as seen from Docker. For a cloud deployment, change it to `https://<deployment>.convex.site`. It's set in two places: the **Config** node in B and the first line of **Prepare automation-error report** in C.

| Workflow | Trigger | What it does |
|---|---|---|
| **A · Loan notifications** | Webhook `POST /webhook/loan-event` (from the Convex outbox) | Verifies the signature against the raw body (constant-time, ±5 min), then emails the one person who needs to act. Answers 401 if the signature is wrong. A resent `webhook-id` is acknowledged but not emailed again. |
| **B · Due-date reminders** | Daily 09:00 UTC (plus a manual trigger for testing) | Signed `POST /api/due-reminders`, then one email per reminder, then a signed `POST /api/reminder-status` for each one (`sent` or `failed`). If one email fails, the rest still go out; if any write-back fails, the run fails and C raises an alert. |
| **C · Error handler** | Error workflow for A and B | Emails ops (masking any email addresses) and sends a signed `POST /api/automation-error` to Convex with IDs and the message only. |

Retries:

- Convex → n8n: up to 8 attempts with backoff, then the event shows in **Admin → Failed deliveries**.
- Inside n8n: HTTP and email nodes retry 3 times, 5 s apart.
- n8n → Convex: write-backs are idempotent, keyed by `reminderKey` and by `webhook-id`.

After editing a workflow in the n8n editor, run `npm run n8n:export`. It writes clean JSON to `n8n/workflows/` and fails if anything there looks like a secret.

**Demo data for reminders.** The seed (see **5. Demo data**) records reminder history for its loans. It leaves one reminder for n8n to send today: "due back tomorrow" for the drill you're borrowing. Open workflow B in n8n and click **Execute workflow** to see it arrive in Mailpit. To make any loan overdue, run this operator-only command:

```bash
npx convex run presentation/dev:shiftLoanDates '{"loanId":"…","endOffsetDays":-4}'   # due 4 days ago
```

**Try the integration without n8n.** Everything on the Convex side can be exercised from a terminal:

```bash
# n8n → Convex: a signed request, exactly as n8n sends it
CONVEX_INBOUND_SECRET=whsec_… CONVEX_SITE_URL=<your .convex.site URL> \
  node scripts/signed-post.mjs /api/due-reminders '{}'
# → 200 {"today":"…","reminders":[…]}.  Add --tamper or --stale to see 401.
```

| Endpoint (POST, signed) | Body | Answers |
|---|---|---|
| `/api/due-reminders` | `{}` or `{ "today": "YYYY-MM-DD" }` | today's reminders, each with a `reminderKey` |
| `/api/reminder-status` | `{ reminderKey, status: "sent"\|"failed", channel?, error? }` | 200 recorded / already recorded · 422 same key, different body |
| `/api/automation-error` | `{ workflow, message, node?, executionId?, loanId? }` | 200 |

Errors: 401 bad, missing or stale signature · 400 bad body · 413 body over 16 KB · 503 secret not set. A replayed `webhook-id` gets 200 and changes nothing.

Convex → n8n: every loan change writes an outbox row in the same transaction and schedules a delivery. Until `N8N_WEBHOOK_URL` is set, deliveries retry with backoff and then appear under **Admin → Failed deliveries**, where they can be retried once n8n is up.

**Rotating the inbound secret:** set the new value as `CONVEX_INBOUND_SECRET` and the old one as `CONVEX_INBOUND_SECRET_PREVIOUS`, update the n8n credential, then remove `_PREVIOUS`. For the outbound secret, n8n's verify step accepts any `v1` signature in the header, so update n8n's credential first, then Convex.

**n8n tunnel:** A cloud Convex deployment can't reach `localhost:5678`. To receive Convex webhooks locally, expose n8n with a tunnel (e.g. `cloudflared tunnel --url http://localhost:5678`). Expose only `/webhook/*` paths, never the editor, where your tunnel supports path rules. Set `N8N_PUBLIC_URL` in `n8n/.env` and `npx convex env set N8N_WEBHOOK_URL <tunnel>/webhook/loan-event`. Quick Tunnel URLs are public and change on every restart, so update `N8N_WEBHOOK_URL` each time. Calls from n8n to Convex work without a tunnel.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Signed in, but the page says **"We couldn't connect your sign-in"**, or Convex logs `UNAUTHENTICATED` | Convex rejected the Clerk token. Run `npx convex env get CLERK_JWT_ISSUER_DOMAIN` and compare it with the Frontend API URL in Clerk (**Integrations → Convex**); fix it with `npx convex env set …`. Check that the Convex integration is active in Clerk, and that you set the variable on the deployment named in `.env.local` (`CONVEX_DEPLOYMENT`) |
| Clerk error **"No JWT template exists with name: convex"** | The Convex integration isn't activated in Clerk. Activate it (**Integrations → Convex**). The app only asks for that template when the session token lacks `aud: "convex"` |
| Your `users` row shows `email: null` and the name "Neighbor"; `promoteToAdmin` says the user isn't found | The session token has no email or name. Add the claims from **Setup → Clerk, step 4**, then sign out and back in. Check with `npx convex data users` |
| **"Setting up your account…"** doesn't go away | The user row wasn't created. Check the Convex logs for errors from `users:store`; it retries on the next sign-in or reload |
| Loan emails never arrive | Check `npx convex env get N8N_WEBHOOK_URL`, that workflow A is published in n8n, and **Admin → Failed deliveries** for the error |

## Environment variables

| Variable | Set in | Required | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | yes | Clerk in the browser |
| `CLERK_SECRET_KEY` | `.env.local` | yes | Clerk on the server (`auth.protect()`, token for Convex) |
| `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL` | `.env.local` | yes | Written by `npx convex dev` |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex env | yes | Clerk Frontend API URL; Convex accepts only JWTs from this issuer |
| `N8N_WEBHOOK_URL` | Convex env | no | Where loan events are POSTed (`…/webhook/loan-event`). Unset: events wait in the outbox and retry |
| `N8N_INBOUND_SECRET` | Convex env + n8n credential `LendLoop Inbound Secret` | no | Signs Convex → n8n |
| `CONVEX_INBOUND_SECRET` | Convex env + n8n credential `Convex Inbound Secret` | no | Verifies n8n → Convex. Unset: the endpoints answer 503 |
| `CONVEX_INBOUND_SECRET_PREVIOUS` | Convex env | no | The old value, still accepted during a rotation |
| `N8N_VERSION`, `N8N_ENCRYPTION_KEY`, `N8N_RUNNERS_AUTH_TOKEN`, `TIMEZONE`, `N8N_PUBLIC_URL`, `POSTGRES_*` | `n8n/.env` | yes, for n8n | n8n's own infrastructure; see `n8n/.env.example` |
| Convex site URL | **Config** node (B), **Prepare automation-error report** node (C) | — | Base URL of the Convex HTTP endpoints. Not a secret; n8n blocks `$env`, so it lives in the workflow |

Every Convex variable is declared and typed in `convex/convex.config.ts`. The n8n ones are optional, so the app runs before n8n exists. The two HMAC secrets are generated with `node scripts/new-webhook-secret.mjs <NAME>`, which prints the n8n form and the Convex form of the same key. They exist only in the Convex deployment and in n8n Credentials (encrypted at rest), never in this repo or in an exported workflow.

## Architecture

**In one line:** Clean Architecture on the Convex server, MVVM in the React UI, and event-driven integration with n8n through a transactional outbox.

```
┌──────────────────────────── Next.js (App Router) ────────────────────────────┐
│ /  public list: Server Component, fetchQuery(tools.listPublic) in Suspense   │
│ /(app)/*  auth.protect() in every page → Screen = ViewModel hook → View      │
└────────────────────────────────────┬─────────────────────────────────────────┘
                                     │ Clerk JWT (useQuery / useMutation, live)
┌────────────────────────────────────▼──────────────────────────── Convex ─────┐
│ presentation/   builders: public · identity · authed · admin · internal ·    │
│                 signedHttpAction. Thin: auth → args → use case → DTO         │
│ application/    use cases (one transaction each) + ports                     │
│ domain/         loan state machine, policies, cadence: pure TypeScript       │
│ infrastructure/ repos over ctx.db, outbox, scheduler, HMAC, clock            │
│                                                                              │
│ loan change ──same transaction──► outbox row ──scheduler──► deliver action   │
│ crons: sweep outbox every minute · prune webhook receipts daily              │
└──────────────┬───────────────────────────────────────────────▲───────────────┘
   signed POST │ /webhook/loan-event              signed POST  │ /api/due-reminders
   (retries,   │                                               │ /api/reminder-status
    backoff)   │                                               │ /api/automation-error
┌──────────────▼───────────────────────────────── n8n (Docker) ┴───────────────┐
│ A · notifications     B · daily reminders 09:00 UTC     C · error handler    │
│ verify → email        fetch → email → write back        alert + report       │
└──────────────────────────────────────┬───────────────────────────────────────┘
                                       ▼ SMTP (Mailpit locally)
```

### Server: Clean Architecture, adapted for Convex

Dependencies point inward only, and ESLint enforces it (`eslint.config.mjs`).

| Layer | Folder | Contains | May import |
|---|---|---|---|
| Domain | `convex/domain/` | `Loan` state machine (`assertTransition`), derived overdue, reminder cadence, access policies (`canDecide`, `canViewLoan`…), typed errors | nothing |
| Application | `convex/application/` | One function per use case (`requestLoan`, `decideLoan`, `recordReminderStatus`…), read-side queries, ports (`LoanRepo`, `EventPublisher`, `Clock`…) | domain |
| Infrastructure | `convex/infrastructure/` | Repositories over `ctx.db` with index-shaped methods, outbox publisher, delivery scheduler, Standard Webhooks signing, clock | application, domain, Convex |
| Presentation | `convex/presentation/` | `_builders.ts` (the only file allowed raw Convex builders), exported functions, DTO mappers | everything; `lib/container.ts` is the composition root |

Where I adapted the textbook version for Convex:

- **No Unit of Work.** Each mutation is already one ACID transaction, so a use case is one transaction.
- **Repositories have index-aware methods** (`listByOwnerAndStatus`), not a generic `find(filter)` that would hide table scans.
- **The event bus is an outbox table** written in the same transaction.
- **Queries take `today` as an argument.** They never read the clock, which keeps them cacheable.

### UI: MVVM with hooks

```
features/<feature>/
  model/        pure formatting: DTO → view model (labels, "Due back tomorrow", "2 days ago")
  viewmodels/   use<Screen>VM(): the only place that calls Convex (useQuery/useMutation)
  views/        presentational components: props in, JSX out. No Convex, no Clerk
  <Screen>.tsx  "use client" glue: <View vm={useVM()} />, plus slots (e.g. the Activity panel)
```

Lint rules keep views free of Convex and Clerk imports and stop features importing each other. Shared pieces live in `components/ui` (Button, Dialog on native `<dialog>`, Tag, EmptyState, Toast) and `lib/` (dates, the undo hook, the announcer).

### Integration: outbox in, signed requests out

1. A mutation changes a loan and, **in the same transaction**, inserts an `outbox` row and schedules delivery.
2. The `deliver` action claims the row (a 60 s lease), builds the payload from current data, signs it, and POSTs it with a 20 s timeout. It records the outcome in a second mutation.
3. Failures retry 8 times with full-jitter backoff (delays that double from 30 s, at most about an hour in total, `Retry-After` honoured) and then show under **Admin → Failed deliveries**. A sweep cron picks up expired leases and lost schedules.
4. n8n calls back with signed POSTs. Convex verifies the signature, dedupes on `webhook-id` and writes idempotently.

### Repository map

```
app/                 routes: / (public), (app)/tools|listings|requests|incoming|admin
components/          AppShell, ui/ primitives
features/            tools · loans · admin  (MVVM, see above)
lib/                 dates, today (UTC), labels, undo, announcer, user-facing errors
convex/              domain · application · infrastructure · presentation · lib/container
                     schema.ts, http.ts (routes), crons.ts, convex.config.ts (typed env)
n8n/                 docker-compose.yml (n8n + Postgres + runners + Mailpit), workflows/*.json
scripts/             new-webhook-secret, signed-post, n8n-import, n8n-export
tests/               domain · application (fakes) · convex (convex-test) · features · lib
```

## Decisions

"Chose X over Y because Z." The longer reasoning is in `PLAN.md` §3.5 and the decision notes in `PHASES.md`.

| Chose | Over | Because |
|---|---|---|
| Rules enforced in Convex functions; the UI only hides buttons | Checks in components or in Next.js routes | One security boundary. Every public function is listed in an RBAC test matrix that tests anonymous, unsynced, user, owner and admin access |
| Custom builders (`authedMutation`, `adminQuery`…) plus a lint ban on raw builders | Checking auth inside each handler | An endpoint can't forget the auth check, and `publicQuery` is allowed only for `tools.listPublic` |
| Role stored on the Convex `users` row, promoted only by an internal mutation | Clerk metadata, or a role the client sets | Single source of truth next to the data; can't be self-assigned |
| Transactional outbox + scheduler | Calling n8n from the mutation | Mutations can't make network calls. A user's action never waits on, or fails because of, n8n, and no event is lost or sent for a rolled-back change |
| Standard Webhooks (HMAC-SHA256 over `id.timestamp.body`) both ways | A shared bearer token, or n8n's header auth | Signs the body, protects against replays (timestamp plus `webhook-id`) and supports rotation. It's a published spec with a test vector, which our tests check |
| Convex owns the reminder cadence; n8n only delivers | Cadence logic in n8n | Business rules stay in tested TypeScript; n8n is replaceable plumbing |
| Idempotency on semantic keys (`loanId:day`, `webhook-id`, `eventId`) | Trusting each workflow to run once | n8n retries and people click "Execute" twice; the database stays correct either way |
| Overdue derived (`approved && endDate < today`) | An `overdue` status updated by a cron | It can't drift out of date, and there's one fewer state to keep in sync |
| Undo windows for decline, cancel and mark returned; confirmation dialogs only for delete | A confirm dialog on everything | Confirmations get clicked through. Undo holds the action on the client, so n8n never hears about something the user took back |
| Contact details only while a loan is approved | Showing emails on every request | Data minimization: people share contact details only when they need to arrange a handover |
| Fixed UTC calendar days everywhere | Local time zones | Server, client and the n8n schedule agree on what "today" is; a date never shifts by a day |
| Mailpit for local email | A real provider during development | Every email is visible at `localhost:8025`, nobody is emailed by accident, and production only needs a different SMTP credential |
| Postgres for n8n, runners in their own container | n8n's default SQLite and in-process code | Matches n8n's production guidance; Code nodes run in a separate sandbox where `crypto` is the only Node.js built-in allowed |

## Security and data minimization

**Access control.**

- Every Convex function goes through a builder that establishes who the caller is.
- Per-resource rules are pure functions in `convex/domain/user.ts`.
  - **Owners** decide on and mark returned only for their own tools.
  - **Borrowers** cancel only their own requests.
  - **Admins** remove any listing, see every loan, toggle Trusted Lender and retry failed deliveries. They do *not* approve requests on an owner's behalf.
- `tests/convex/rbac.test.ts` finds every public function automatically and fails if one isn't in the matrix.
- Domain errors reach the client as `ConvexError({ code })`; other errors stay generic.

**Pages.** Every page under `app/(app)` calls `auth.protect()`, and a Clerk lint rule fails `npm run lint` if one doesn't. The admin page also checks the role on the server and returns 404 to non-admins.

**Webhooks, both ways (Standard Webhooks):**

- Signed over `webhook-id.webhook-timestamp.body`.
- Timestamps more than 5 minutes off are rejected.
- Signatures are compared in constant time.
- A replayed `webhook-id` gets 200 and changes nothing (Convex keeps receipts for 7 days; workflow A remembers ids for 2 days).
- Convex rejects bodies over 16 KB with 413 and unsigned requests with 401. If the secret isn't set, it answers 503 rather than accepting anything.
- Rotation: Convex accepts `CONVEX_INBOUND_SECRET_PREVIOUS`, and n8n accepts any matching `v1` signature in the header.
- n8n checks signatures against the **raw body bytes**, never re-serialized JSON. Its Code node never sees the secret: the Crypto node computes the HMAC from a Credential.

**Secrets:**

- Secrets live only in Convex env and n8n Credentials, encrypted with `N8N_ENCRYPTION_KEY`.
- n8n blocks `$env`, so no workflow can read the database password or encryption key.
- `npm run n8n:import` sends credentials into the container over stdin.
- `npm run n8n:export` strips instance fields and **fails if anything in the exported workflows looks like a secret**.
- `.env*` (except `.env.example`), `n8n/.env` and `.convex/` are git-ignored.

**What each system gets (data minimization):**

| Data | Who sees it |
|---|---|
| Public page | Tool name and category. No owner, no description, no availability |
| A loan event to n8n | 12 fields: event id and type, loan id and status, tool name, dates, the **recipient's** name and email, the other person's name. Never the other person's email |
| A due reminder to n8n | Loan id, reminder key and kind, recipient name and email, tool name, end date, days overdue |
| n8n → Convex write-backs | Reminder key, status, channel, error text (≤ 500 chars). Unknown fields are dropped |
| n8n executions | Successful runs of A and B aren't saved, so names and emails don't sit in n8n's database. The error workflow masks email addresses before alerting |
| Activity timeline | Event type, time, and who it was for. No email addresses, no error text; automation errors are shown to admins only |
| Admin loans table | Names only; admins don't need emails to moderate |

## Reliability

| Failure | What happens |
|---|---|
| n8n is down or slow | The user's action still succeeds. The outbox retries 8 times with backoff (delays that double from 30 s with full jitter; at most about an hour in total, longer if n8n sends `Retry-After`), then the event appears under **Admin → Failed deliveries** with a Retry button. Retries reuse the event id, so nobody is emailed twice |
| `N8N_WEBHOOK_URL` not set yet | Counted as retryable, so setting it later recovers on its own |
| The delivery action crashes mid-flight | The lease expires after 60 s and the minute sweep picks the row up again |
| n8n's 200 is lost and Convex resends | Workflow A recognises the `webhook-id` and replies 200 "skipped" without a second email |
| The mail server fails inside A | The node retries 3 times. Then A fails, so Convex retries the event later, and workflow C records the failure in Convex and alerts ops |
| Workflow B runs twice, or n8n retries a write-back | `/api/due-reminders` leaves out reminders already recorded for today. `/api/reminder-status` stores one row per `reminderKey`: the same body again does nothing, a different body gets 422, and "failed" may be upgraded to "sent" |
| One reminder email fails | The others still go out (continue-on-fail per item), the failure is written back as `failed`, and if any write-back fails the run fails so C alerts |
| A loan stays out | 3 borrower reminders, then one escalation to the lender on day 4, then nothing. Automation hands over to people instead of nagging |

Verified end to end on the local stack (see `PHASES.md`, Phase 6):

- a notification arrived in Mailpit within 2 s;
- B run twice produced no duplicates;
- with Mailpit stopped, C recorded the error and the outbox delivered on its own once the mail server was back;
- bad and stale signatures got 401.

## Testing

```bash
npm run check        # ESLint (architecture rules included) + tsc + Vitest: 297 tests
```

| Suite | Covers |
|---|---|
| `tests/domain` | State machine, date ranges, overdue and cadence, every policy |
| `tests/application` | Use cases against in-memory fakes: requests and overlaps, decisions, delivery and retry policy, write-back idempotency, the activity timeline |
| `tests/convex` | The real functions with `convex-test`: the RBAC matrix, the loan lifecycle with real indexes, signed HTTP endpoints (tampered, stale, replayed), outbox delivery with fake timers, the seed |
| `tests/infrastructure` | Webhook signing, including the Standard Webhooks spec test vector |
| `tests/features`, `tests/lib` | View-model wording, relative times, date display |

## What I'd change for production

**Integration**

- **Durable delivery:** move the hand-rolled outbox delivery onto Convex's Workpool component. That gives bounded parallelism and retries out of the box. Keep the outbox table as the record, and alert when anything lands in failed deliveries instead of waiting for an admin to look.
- **n8n:** queue mode with Redis and workers, HTTPS only, SSO, and an allow-list so only `/webhook/*` is reachable from the internet (the editor stays private).
- **Workflow config:** move the Convex site URL into an n8n Variable or a project-level setting, so it isn't in two nodes.
- **Email:** a real provider (Postmark or SES) with templates, a verified domain, bounce handling, and per-user notification preferences and unsubscribe.
- **Secrets:** a secrets manager with scheduled rotation (the code already accepts two secrets at once).

**Product and data**

- **Users:** Clerk webhooks (Svix-verified) so profile changes and deletions sync without waiting for the next sign-in. Admin promotion through an admin UI with an audit log instead of the CLI.
- **Time zones:** reminders in each user's time zone rather than fixed UTC.
- **Retention and GDPR:** delete or export a user's data, prune old automation events and outbox rows, and anonymize loan history after a set period.
- **Abuse:** rate limits on mutations and HTTP endpoints (Convex rate-limiter component), request caps per user, and report/block for listings.

**Operations**

- **Observability:** structured logs with correlation ids (outbox event id ↔ n8n execution id), Sentry for Next.js and Convex, alerts on failed deliveries and on C firing, uptime checks for the webhook.
- **Environments:** separate Convex and n8n deployments for preview, staging and production; CI running `npm run check` and the n8n export secret scan on every PR; preview deployments per branch.
- **More tests:** Playwright end to end, contract tests that run the exported workflows against a stub Convex in CI, and accessibility checks (axe).
- **Remove the dev-only functions** (`presentation/dev.ts`: seed and date shifting) from production builds, or guard them behind an env flag.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Next.js dev server |
| `npm run dev:convex` | Convex dev (sync functions, generate types) |
| `npm run lint` | ESLint: Clean Architecture, MVVM and feature-isolation import rules, Convex and Clerk auth-protection rules |
| `npm run typecheck` | Generate Next route types, then `tsc --noEmit` |
| `npm test` | Vitest |
| `npm run check` | lint + typecheck + test |
| `npm run n8n:up` / `n8n:down` / `n8n:logs` | Manage local n8n |
| `npx convex run presentation/dev:seed '{"email":"…"}'` | Demo neighbors, tools and loans (see Demo data) |
| `npm run n8n:import` | Create the n8n credentials, import and publish the workflows (see n8n setup) |
| `npm run n8n:export` | Export the workflows to `n8n/workflows/` and check them for secrets |
| `node scripts/new-webhook-secret.mjs <NAME>` | Generate a webhook secret in both forms (n8n credential, Convex env) |
| `node scripts/signed-post.mjs <path> [json]` | Send a signed request to a Convex endpoint (see above) |
