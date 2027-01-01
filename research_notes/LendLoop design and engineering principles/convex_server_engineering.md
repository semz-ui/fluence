# Convex Server Engineering: Applying a Pragmatic Clean Architecture to LendLoop on Convex

Scope: Convex 1.x (project uses 1.52), Clerk 7, Next.js 16. Layers in use: `convex/domain` (pure TS), `convex/application` (use cases + ports: ToolRepo, LoanRepo, EventPublisher, Clock), `convex/infrastructure` (ctx.db repos, outbox publisher, HMAC, n8n client), `convex/presentation` (the only files that export Convex functions), and `convex/http.ts`. Research date: 2026-12-30. Docs were fetched live. Where they differ from older guidance, that is flagged.

## 1. Official Convex "Best Practices": what they recommend and how they fit the layering

### Takeaway
The official best-practices page already asks for a pragmatic layered design: thin exported functions, logic in plain TS helpers (a `convex/model` folder), validators and access control on every public function, and `internal.*` functions for anything scheduled or server-only. LendLoop's `presentation`/`application`/`infrastructure` split is a stricter version of the docs' "thin wrapper + model/ helpers" advice, so it is compatible. Some rules, though, must hold inside the infrastructure adapters: indexes not `.filter`, bounded `.collect`, table name passed to `ctx.db`, and no `Date.now()` in queries.

### Cited Findings
- **Await all promises.** Do not leave `ctx.scheduler.runAfter` or `ctx.db.patch` unawaited, since "you may run into unexpected behavior". Enable typescript-eslint `no-floating-promises`. — [Convex Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **Avoid `.filter` on DB queries.** "Conditions in `.withIndex` or `.withSearchIndex` are more efficient than `.filter`." Use an index, or filter in TS code. Filtering after `.paginate` can return short or empty pages. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **Use `.collect` only for small result sets.** "All results returned from `.collect` count towards database bandwidth." For roughly 1000+ docs, use an index, paginate, `.take(n)`, or denormalize counts. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **Avoid redundant indexes.** "Indexes like `by_foo` and `by_foo_and_bar` are usually redundant", because each index is another copy of the data. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **Argument validators on all public functions.** Return validators are optional. Lint rule: `require-args-validator`. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **Access control in all public functions.** Use `ctx.auth.getUserIdentity()` plus per-resource checks. "Don't use a function argument which could be spoofed (e.g. email) for access control checks." Prefer granular functions, such as separate mutations for separate fields, over one broad `update`. Helpers named `require*`/`assert*`/`check*`/`ensure*`/`can*`/`has*` are recognised by the `require-access-control` lint rule. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **Only schedule or `ctx.run*` internal functions.** Use `internal.*` in `runQuery`/`runMutation`/`runAction`, the scheduler and `crons.ts`, not `api.*`. To share logic, have a public and an internal function call the same helper. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **Helper functions for shared code.** Keep most logic in plain TS modules, such as `convex/model`, so that `query`/`mutation`/`action` exports stay thin wrappers. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **`runAction` only to switch runtimes.** "`runAction` should almost always be replaced with calling a plain TypeScript function." Keep Node functions in their own directory. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **Avoid sequential `ctx.runQuery`/`ctx.runMutation` from actions.** "Each `ctx.runMutation` or `ctx.runQuery` runs in its own transaction", so separate calls can see inconsistent data. Combine related work into one call. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **Use `ctx.runQuery`/`runMutation` sparingly inside queries and mutations.** Use plain helpers instead. Exceptions are components and partial rollback with try/catch. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **Pass the table name in `ctx.db` calls:** `ctx.db.get("movies", id)`, and likewise `patch`, `replace` and `delete`. "Passing the table name adds an additional safeguard." The `explicit-table-ids` lint rule can autofix this. — [Best Practices](https://docs.convex.dev/understanding/best-practices/) *(Newer API form. Check that it is available in convex 1.52.)*
- **No `Date.now()` in queries.** "If your query depends on the current time, it might return stale results", and it also invalidates the cache more often. Instead, set a flag from a scheduled function, or have the client pass a time argument rounded to the minute, for example. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)
- **Read env vars through the typed `env` object.** Declare them in `convex/convex.config.ts` and import `env` from `_generated/server` rather than using `process.env`. Deploys fail early if a required variable is missing. Lint rule: `no-process-env`. — [Best Practices](https://docs.convex.dev/understanding/best-practices/) *(Flag: this is recent guidance and older tutorials use `process.env`. Check that the project's convex version supports it.)*
- **"Zen of Convex".** "With very few exceptions, every read operation in your app should happen via a query function." Keep queries and mutations light (about 100ms or less). "Never use an action if a query or mutation will get the job done." Don't call actions from the browser: a mutation writes a record and schedules the action. "Think in workflows": action → mutation → action. Build server abstractions with plain TS code. Don't use mutation return values to drive UI state. — [Zen of Convex](https://docs.convex.dev/understanding/zen)

### Inferences
- `convex/presentation` corresponds to the docs' "thin wrappers". Each file should contain only validators, auth/role resolution and a call into one use case. Business logic must not live there.
- Rules that only the infrastructure layer can enforce: index-backed reads, bounded `take`/`paginate`, explicit table names. Port method names should express index-shaped queries, such as `listAvailableByOwner(ownerId)` or `findActiveLoanForTool(toolId)`, not generic `find(predicate)`. A generic predicate would force `.filter` or a full `.collect`.
- The `Clock` port is useful, but in **queries** it must not hide `Date.now()`. Time-dependent reads, such as "overdue loans", should take a client-supplied rounded `now` argument or read a status flag set by a scheduled mutation or cron, for example `status: "overdue"`.
- Turn on the Convex ESLint plugin rules: `no-floating-promises`, `require-args-validator`, `require-access-control`, `explicit-table-ids`, `no-process-env`. Add a `no-restricted-imports` rule so that only `convex/presentation/**` (and the custom-function definition file) can import `query`/`mutation`/`action` from `_generated/server`.

### Gaps
- Whether the `require-access-control` and `explicit-table-ids` lint rules and the typed `env` object exist in convex 1.52 specifically could not be confirmed from the docs page, which shows the current version. Check the changelog and the `@convex-dev/eslint-plugin` version.

## 2. Authentication and authorization (RBAC) with Convex + Clerk

### Takeaway
Authenticate with `ctx.auth.getUserIdentity()` against Clerk's JWT, configured via `auth.config.ts` with `applicationID: "convex"`. Map the identity to a row in a `users` table that stores the role. Enforce roles at the function boundary with a convex-helpers custom function, such as `userQuery`/`adminMutation`. Row-level security is a backstop, not the main defence. Roles should live in the Convex DB, which is the source of truth inside transactions, not only in client-visible claims.

### Cited Findings
- **Clerk setup.** Set `CLERK_JWT_ISSUER_DOMAIN`, declared in `convex/convex.config.ts`. `convex/auth.config.ts` lists the provider with `domain: env.CLERK_JWT_ISSUER_DOMAIN, applicationID: "convex"`. Wrap the app in `<ConvexProviderWithClerk useAuth={useAuth}>` inside a Client Component, and "It's important that `<ClerkProvider>` wraps `<ConvexClientProvider>`, and not the other way around." — [Convex + Clerk](https://docs.convex.dev/auth/clerk)
- **UI auth state.** Use `useConvexAuth()`, not Clerk's `useAuth()`, for custom checks, because the Convex hook confirms the backend validated the token. Use the `<Authenticated>`/`<Unauthenticated>`/`<AuthLoading>` helpers. — [Convex + Clerk](https://docs.convex.dev/auth/clerk)
- `getUserIdentity` returns `null` when the caller is unauthenticated. The `fva` claim is excluded from the identity so authenticated queries are not re-run on every token refresh. For step-up auth, use Clerk reverification. — [Convex + Clerk](https://docs.convex.dev/auth/clerk)
- **Storing users.** There are two options: a mutation called from the client after login (keyed by `tokenIdentifier`, index `by_token`), or a Clerk webhook to a Convex HTTP endpoint that verifies the signature with `CLERK_WEBHOOK_SECRET` and runs internal upsert/delete mutations (keyed by `subject` → `externalId`, index `byExternalId`). The choice between `tokenIdentifier` and `subject` affects "how multiple providers interact, and how hard it will be to migrate to a different provider." Only stored users allow data not in the JWT. — [Storing Users in the Convex Database](https://docs.convex.dev/auth/database-auth)
- **Authorize at the endpoint.** "One of the first things you should do in your functions is authenticate the entity, then authorize their request." Use custom wrappers such as `userMutation`/`teamMemberMutation` for consistency. Store roles in a membership/role table and compare ordered role levels. A required `role` parameter on the custom function "will force you (and LLMs) to select what role the endpoint needs." — [Stack: Authorization](https://stack.convex.dev/authorization)
- **RLS.** RLS "should be a fallback", not "the first or only line of defense". Being too comprehensive "can lead to unnecessary database bandwidth usage and hairy code". Silent filtering can hide missing data and break pagination. Client checks are "a UX consideration, not a security strategy!" "Assuming that upstream middleware already checked certain permissions can be dangerous." Co-locate authorization with user intent. — [Stack: Authorization](https://stack.convex.dev/authorization)
- **Custom functions.** `customQuery`/`customMutation`/`customAction` (with `customCtx`) can add `ctx.user` and replace `ctx.db` with an RLS-wrapped reader or writer. The author advises against nested wrappers like `withUser(withSession(...))`: "do it all in one place when possible". To enforce use of the wrappers, rename or remove the raw builders, or add ESLint `no-restricted-imports` against bare `query`/`mutation`/`action`. — [Stack: Custom Functions](https://stack.convex.dev/custom-functions)
- **convex-helpers RLS.** `wrapDatabaseReader`/`wrapDatabaseWriter` with `Rules`. "By default, tables with no rule have `defaultPolicy` set to "allow"". Pass `{ defaultPolicy: "deny" }` to change it. — [convex-helpers README](https://raw.githubusercontent.com/get-convex/convex-helpers/main/README.md)

### Inferences
- **Recommended LendLoop design.** Have one `users` table: `{ clerkId (subject) or tokenIdentifier, name, email, role: v.union(v.literal("user"), v.literal("admin")) }`, with an index on the identity key. Then add two custom builders in `convex/presentation/_builders.ts` (or similar):
  - `authedQuery`/`authedMutation`, which resolve identity → user doc → `ctx.viewer`
  - `adminQuery`/`adminMutation`, which additionally assert `role === "admin"` and throw a `ConvexError({ code: "FORBIDDEN" })`
- **Where the domain fits.** Pass `viewer` (id + role) into the application use case as an explicit actor parameter. Resource-level rules, such as "only the tool owner can approve a loan request", are domain or application policy functions, for example `canApproveLoan(actor, tool)`. They are pure, unit-testable, and should be named `can*`/`assert*` so the lint rule recognises them.
- **Roles in the DB, not in Clerk claims.** Keep the role in the Convex `users` table. Clerk `publicMetadata` → JWT template claims would also work, but tokens can be stale until refresh and the claims sit outside Convex's transaction. Changing a role is then a single admin mutation.
- **Identity key.** For a single-provider app, keying on `subject` (Clerk user ID) via a Clerk webhook is the cleanest way to stay in sync. The client "ensureUser" mutation is simpler but must be idempotent, as an upsert. Either works. Pick one and document it.

### Gaps
- The Clerk doc page did not list every `UserIdentity` field Clerk populates, the steps for Clerk JWT template custom claims, or anything specific to Clerk v7. Check Clerk's own Convex integration docs. Also not covered: Next.js server-side `fetchQuery`/`preloadQuery` with `getToken({ template: "convex" })`.

## 3. Transactions, OCC, idempotency, the outbox pattern, scheduler semantics and retries

### Takeaway
Convex mutations are serializable, deterministic transactions that are retried automatically on OCC conflicts. Scheduling from a mutation is atomic with its writes, which makes Convex a natural host for a transactional outbox. However, scheduled **actions** run at most once and are never retried automatically. LendLoop's outbox → n8n delivery therefore needs its own retry loop: either an outbox status machine driven by scheduled mutations, or the Workpool component with backoff. The receiving side needs an idempotency key.

### Cited Findings
- **Serializable OCC.** Each transaction is a "declarative proposal to write records on the basis of any read record versions". On conflict, "we can simply re-run the transaction". Mutations must be deterministic and must have no external side effects, such as charging a payment API. — [OCC and Atomicity](https://docs.convex.dev/database/advanced/occ)
- **Determinism in the runtime.** In queries and mutations, `Math.random()` is seeded, and "`Date.now()` will return the same result for the entirety of your function's execution". `fetch` is "in Actions only". — [Runtimes](https://docs.convex.dev/functions/runtimes)
- **Transactional scheduling.** "Scheduling functions from mutations is atomic with the rest of the mutation." If the mutation fails, nothing it scheduled runs. — [Scheduled Functions](https://docs.convex.dev/scheduling/scheduled-functions)
- **Execution guarantees.** "Once scheduled, mutations are guaranteed to be executed exactly once", and Convex retries internal errors. Actions are not retried automatically and run at most once. The documented workaround is to schedule a mutation that checks whether the outcome was achieved and reschedules the action if not. — [Scheduled Functions](https://docs.convex.dev/scheduling/scheduled-functions)
- **Scheduling from actions is not transactional.** "An action might succeed to schedule some functions and later fail", and those scheduled functions still run. — [Scheduled Functions](https://docs.convex.dev/scheduling/scheduled-functions)
- **`runAfter(0)`** "is used to immediately add a function to the event queue". It is useful for triggering an action only when a mutation succeeds. — [Scheduled Functions](https://docs.convex.dev/scheduling/scheduled-functions)
- **Cancel semantics.** If a scheduled function hasn't started, it won't run. If it has started, it finishes, but anything it schedules won't run. Since convex 1.50.0, a scheduled mutation cannot cancel itself: doing so throws `ScheduledFunctionCancelingItself`. — [Scheduled Functions](https://docs.convex.dev/scheduling/scheduled-functions)
- **Limits.** One mutation can schedule 1000 functions. Scheduled argument size is 4 MiB each, and there can be 1,000,000 outstanding scheduled functions. — [Limits](https://docs.convex.dev/production/state/limits). The total scheduled argument size per function is given as "8MB" on [Scheduled Functions](https://docs.convex.dev/scheduling/scheduled-functions) and as 16 MiB on [Limits](https://docs.convex.dev/production/state/limits). **The two pages conflict. Treat 8 MB as the safe bound.**
- **Workpool.** "Workpool runs async functions similar to `ctx.scheduler.runAfter(0, ...)`, but it limits the number of functions that can run in parallel." Retries are configured with `maxAttempts`, `initialBackoffMs` and `base`. "Each subsequent retry waits `initialBackoffMs * base^<retryNumber - 1>`", with jitter. `retryActionsByDefault` and `defaultRetryBehavior` set defaults, for example `{ maxAttempts: 3, initialBackoffMs: 1000, base: 2 }`. `NonRetryableError` stops retries. `onComplete` "will always be called, whether the work was successful, failed, or was canceled", and runs "in a different transaction than the job enqueued". `pool.status(id)` is reactive. Retries are meant for idempotent actions; for non-idempotent work, set `retry: false`. Keep `maxParallelism` under about 100 on Pro and about 20 on the free plan, across all pools. Workpool "has some overhead" compared with the raw scheduler. `enqueueAction` can be called inside a mutation alongside DB writes. — [get-convex/workpool](https://github.com/get-convex/workpool); [Workpool component page](https://www.convex.dev/components/workpool)
- **Triggers (convex-helpers)** run in the same transaction as the write, but "only run through `mutation`s and `internalMutation`s when wrapped with `customFunction`s". They do not run for dashboard edits or `npx convex import`. — [convex-helpers README](https://raw.githubusercontent.com/get-convex/convex-helpers/main/README.md)

### Inferences
- **The outbox design is sound and idiomatic.** In one use-case mutation:
  1. Apply the domain change, such as loan `requested → approved`.
  2. Insert an `outbox` row: `{ eventId, type, payload, status: "pending", attempts: 0, nextAttemptAt }`.
  3. `await ctx.scheduler.runAfter(0, internal.presentation.outbox.deliver, { outboxId })`.

  All three commit atomically, or none do. This is the guarantee a classic outbox gives, and Convex provides it natively.
- **Delivery action.** The action calls the n8n client (fetch, with an HMAC-signed body) and then runs a **single** `internal` mutation, `markDelivered` or `markFailed(attempts+1, nextAttemptAt)`. On failure, that mutation reschedules `deliver` with exponential backoff. A cron, such as every 5 minutes, should sweep `pending` rows whose `nextAttemptAt` has passed. This covers the at-most-once action semantics and guards against lost scheduled jobs.
- **Workpool alternative.** Replace the hand-rolled backoff with `pool.enqueueAction(ctx, internal...deliver, {outboxId}, { retry: true, onComplete: internal...onDeliveryComplete, context: {outboxId} })` inside the same mutation. This is less code. The cost is a component dependency and some overhead. The outbox table is still the audit log and source of truth either way.
- **Idempotency.** Delivery is at-least-once in practice: an action can time out after n8n has already received the request, and then gets retried. So send `eventId` (the outbox `_id`, or a UUID stored on the row) as an idempotency key header, and have n8n dedupe on it. For inbound n8n callbacks, store processed `callbackId`/`eventId` values in a `processedWebhooks` table, or make the target state transition idempotent, for example "already returned → no-op".
- **The `EventPublisher` port** should therefore be a *transactional* publisher: in mutations it writes outbox rows and schedules delivery. It must never call `fetch` directly, because mutations cannot have side effects and `fetch` is unavailable there anyway.
- **Avoid hot documents.** Do not keep a single global "counter" or "outbox head" document that every mutation writes, because it causes OCC contention. Per-event rows plus an index on `status, nextAttemptAt` avoid this.

### Gaps
- The OCC page did not give guidance on hot or contended documents. The action-retrier component page returned 404, so whether it is deprecated in favour of Workpool could not be confirmed. The Workpool README did not compare the two.

## 4. HTTP actions: raw body, signature verification, status codes, Web Crypto

### Takeaway
HTTP actions take a Fetch-API `Request` and return a `Response`. Read the raw body with `request.text()` or `request.arrayBuffer()`, verify the HMAC with Web Crypto (`crypto.subtle`, available in the default Convex runtime without `"use node"`), and then run one internal mutation. HTTP actions are never retried by Convex, so return meaningful status codes and let n8n retry.

### Cited Findings
- Bodies can be read with "`.text()`, `.json()`, `.blob()`, and `.arrayBuffer()`". Arguments are not validated. The handler ctx provides `runQuery`/`runMutation`/`runAction`. Responses use the Fetch `Response`. Limits: multipart bodies 20 MiB, responses 100 MiB, 64 MiB memory. HTTP actions "will not be automatically retried by Convex when errors occur". CORS and OPTIONS preflight must be handled manually. Auth can use `Authorization: Bearer <JWT>` with `ctx.auth.getUserIdentity()`. — [HTTP Actions](https://docs.convex.dev/functions/http-actions)
- **Default runtime Web APIs** include `crypto`, `CryptoKey`, `SubtleCrypto`, `TextEncoder`/`TextDecoder`, `atob`/`btoa`, `Request`/`Response`/`Headers`. — [Runtimes](https://docs.convex.dev/functions/runtimes)
- **`"use node"` restrictions.** "Use of the Node.js environment is restricted to action functions only", and such files "should not contain any Convex queries or mutations". Non-node files must not import node files. Node 24 is the default; 22, 24 and 26 are supported via `convex.json`. — [Runtimes](https://docs.convex.dev/functions/runtimes)
- **Verification pattern.** Read the raw body (`arrayBuffer()`), import the secret with `crypto.subtle.importKey` (HMAC, SHA-256), and verify with `crypto.subtle.verify`, which is a constant-time comparison. Parse JSON only after verification. — [Hookdeck: Convex webhooks guide](https://hookdeck.com/webhooks/platforms/guide-to-convex-webhooks-features-and-best-practices); [Deno webhook example](https://docs.deno.com/examples/http_server_webhooks/) *(These are third-party sources. No official Convex page with an HMAC example was retrieved.)*
- The official Clerk-webhook flow verifies the signature in an httpAction and then calls internal upsert/delete mutations. — [Storing Users](https://docs.convex.dev/auth/database-auth)

### Inferences
- **`convex/http.ts` stays thin**, as a presentation adapter:
  1. `const raw = await req.text()`
  2. Verify `X-LendLoop-Signature` (and a timestamp header against a ±5 min window to stop replays) using `infrastructure/hmac.ts` with `crypto.subtle`. No `"use node"` is needed.
  3. Return `401` on a bad signature.
  4. `JSON.parse` and validate the shape with a Convex validator, or Zod via convex-helpers. Return `400` if invalid.
  5. Make **one** `ctx.runMutation(internal.presentation.callbacks.apply, {...})`, which contains the idempotency check and the domain transition.
  6. Return `200` or `202`. Return `409`/`422` for domain rejections (ConvexError) and `500` for unexpected errors, so n8n's retry logic behaves correctly.
- Sign outbound webhooks to n8n with the same Web Crypto helper, keyed from the typed `env`. Because the HMAC helper uses only Web Crypto, it can be unit-tested in Vitest's edge-runtime.
- Avoid `"use node"` unless a Node-only SDK is required. If one is, isolate it in `convex/infrastructure/node/` and call it via an internal action. That is the one legitimate use of `runAction` according to the best-practices page.

### Gaps
- No official Convex docs page with a step-by-step HMAC verification example was retrieved. The httpAction timeout is not stated on the HTTP actions page.

## 5. Error handling: ConvexError vs thrown Errors

### Takeaway
Throw `ConvexError` with a structured `data` payload, such as `{ code, message }`, for expected domain or application failures. Unexpected `Error`s are hidden from clients in production. Throwing inside a mutation rolls back all of its writes and scheduled jobs.

### Cited Findings
- Throw `new ConvexError(data)`. `data` can be any Convex value, such as a string or an object with `code`/`severity`. The client checks `error instanceof ConvexError` and reads `error.data`. Alternatively, return a result value such as `{ error: "EMAIL_ADDRESS_IN_USE" }`. — [Application Errors](https://docs.convex.dev/functions/error-handling/application-errors)
- For non-ConvexError errors, "prod deployments will not reveal any more information about it to the client". — [Application Errors](https://docs.convex.dev/functions/error-handling/application-errors)
- In mutations, "throwing an error will prevent the mutation transaction from committing". — [Application Errors](https://docs.convex.dev/functions/error-handling/application-errors)
- Mutations scheduled from a failed mutation never run. — [Scheduled Functions](https://docs.convex.dev/scheduling/scheduled-functions)

### Inferences
- **Domain layer.** Throw typed plain-TS errors, such as `class DomainError { code: "TOOL_UNAVAILABLE" | "LOAN_INVALID_TRANSITION" | ... }`, or return a `Result`. The domain must not import `convex/values`, so it cannot use ConvexError.
- **Presentation layer.** Map `DomainError` and authorization failures to `ConvexError({ code, message })` in one place. The custom-function wrapper can do this with a try/catch around the handler. Let everything else propagate as an unexpected error, which shows up as a generic "Server Error" in production and in the dashboard logs.
- **Client (MVVM ViewModels).** Map `ConvexError.data.code` to UI messages. Don't rely on error message strings, which also differ in convex-test ([convex-test docs](https://docs.convex.dev/testing/convex-test)).

### Gaps
- No official guidance was found on mapping ConvexError to HTTP status codes in httpActions. The mapping in section 4 is an inference.

## 6. Testing: convex-test + Vitest, and pure domain tests

### Takeaway
Use a two-tier test strategy. (1) Plain Vitest unit tests for `convex/domain` and `convex/application`, with in-memory port fakes, so no Convex is needed. (2) `convex-test` integration tests in the `edge-runtime` environment for presentation functions, auth wrappers, the scheduler and outbox chain, and httpActions. Run the critical flows manually against a dev deployment as well, because convex-test is a mock.

### Cited Findings
- **Configuration.** Set Vitest `environment: "edge-runtime"` and inline `convex-test` under `server.deps`. Vitest 4 uses `projects` for multiple environments, and Vitest 3 used `environmentMatchGlobs`. If functions are not in the default `convex/` folder, pass the result of `import.meta.glob` as the second argument to `convexTest`. Pass the schema so validation is enforced. — [convex-test](https://docs.convex.dev/testing/convex-test)
- **Core APIs.** `t.run` seeds and inspects data directly. `t.withIdentity({...})` gives an authenticated client and auto-generates `subject`/`tokenIdentifier`/`issuer`. — [convex-test](https://docs.convex.dev/testing/convex-test)
- **Scheduler.** Use `vi.useFakeTimers()` and `t.finishInProgressScheduledFunctions()`. For chains, use `t.finishAllScheduledFunctions(vi.runAllTimers)`. — [convex-test](https://docs.convex.dev/testing/convex-test)
- **HTTP.** Mock outbound requests with `vi.stubGlobal("fetch", ...)`. Test HTTP actions with `t.fetch`, which a global fetch mock does not affect. — [convex-test](https://docs.convex.dev/testing/convex-test)
- **Limitations.** Error wording differs, size and time limits are not enforced, ID formats differ, built-ins come from Vercel's Edge Runtime mock and "may differ from Convex's runtime", text and vector search are simplified, and "There is no support for cron jobs". — [convex-test](https://docs.convex.dev/testing/convex-test)

### Inferences
- **Domain tests.** Loan state machine, availability rules, policy functions such as `canApproveLoan`, and overdue calculation with an injected `now`. These are fast and pure, and are the bulk of the tests.
- **Application tests.** Run use cases against `InMemoryToolRepo`/`InMemoryLoanRepo`/`FakeEventPublisher`/`FixedClock`. This is where the Clean Architecture ports pay off.
- **convex-test suites:**
  - (a) Role enforcement: a non-admin calling admin functions gets `FORBIDDEN`, and unauthenticated callers are rejected.
  - (b) Outbox: approving a loan writes an outbox row, and `finishAllScheduledFunctions` with a stubbed `fetch` marks it delivered. A failing fetch increments `attempts` and reschedules.
  - (c) `http.ts` via `t.fetch`: a bad signature gives 401, and a replayed callback is idempotent.
  - (d) Repository adapters really use indexes. Tests can't easily assert this, so it needs code review and lint.
- convex-test has no cron support, so call the sweep function directly in tests.
- If `convex/` is restructured into subfolders, the default module discovery still covers `convex/**`. Only a non-default functions directory needs `import.meta.glob`.

### Gaps
- The exact `vitest.config` snippet and package versions for convex 1.52 were not captured. Copy them from the docs page when implementing.

## 7. Schema design: indexes, validators, union literals, limits

### Takeaway
Define every table in `schema.ts` with strict validators, which are enforced by default. Model status enums as `v.union(v.literal(...))`. Design indexes from the access paths the repositories need, without redundant prefixes. Keep documents small and bounded: no unbounded arrays, such as a loan history stored inside a tool document.

### Cited Findings
- "By default, Convex will enforce that all new and existing documents match your schema." Enum-like constants use `v.literal` combined with `v.union`. Optional fields use `v.optional`. Get types via `Doc<"table">` and `Infer<typeof validator>`. Table-name types are strict by default. Staged validators let a stricter schema be validated in the background, and data should be migrated before tightening. — [Schemas](https://docs.convex.dev/database/schemas)
- convex-helpers validator utilities: `literals`, `partial`, `pick`, `omit`, `doc`, `typedV`, `validate`. Caveat: "this does not validate that the value of v.id is an ID for the given table." — [convex-helpers README](https://raw.githubusercontent.com/get-convex/convex-helpers/main/README.md)
- **Limits:**
  - Document size 1 MiB, 1024 top-level fields, nesting depth 16, 8192 array elements
  - 32 indexes per table, 16 fields per index
  - Per transaction: 32,000 docs scanned, 16,000 docs written, 16 MiB read and 16 MiB written, 4,096 index ranges
  - Query/mutation user-code time 1 s. Convex-runtime actions 30 min, Node actions 25 min
  - Arguments and return values 16 MiB (Node actions 5 MiB)
  - Concurrency (S16 plan): 16 queries, 16 mutations, 64 actions, 8 scheduled jobs

  — [Limits](https://docs.convex.dev/production/state/limits) *(Flag: the action timeout was 10 minutes in older docs and these numbers have changed over time. Re-check before relying on them.)*
- Redundant `by_foo` / `by_foo_and_bar` indexes add storage and write cost. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)

### Inferences
- **Shared enums.** Put status literals in one place, such as `convex/domain/loanStatus.ts`, as `const LOAN_STATUSES = ["requested","approved","active","returned","rejected","cancelled","overdue"] as const`. Build the Convex validator from that list in infrastructure or schema code. This keeps the domain free of Convex imports while staying the single source of truth.
- **Candidate indexes (shape them from use cases):**
  - `tools.by_owner`
  - `tools.by_status`, or `by_neighborhood_and_status` if a community scope exists
  - `loans.by_tool_and_status`, which serves "is this tool currently lent?"
  - `loans.by_borrower_and_status`
  - `loans.by_status_and_dueAt`, which serves the overdue sweep cron
  - `users.by_clerkId`
  - `outbox.by_status_and_nextAttemptAt`
  - `processedCallbacks.by_eventId`
- **Invariants such as "one active loan per tool"** must be enforced inside a single mutation: read via the `by_tool_and_status` index, then insert. Serializable OCC makes this race-free, so no unique constraints are needed.

### Gaps
- Index field-order and naming guidance was not on the schema page. It lives at docs.convex.dev/database/reading-data/indexes, which was not fetched.

## 8. Pitfalls of abstracting `ctx.db` (repository pattern) and how larger Convex codebases are structured

### Takeaway
Convex does **not** officially recommend repositories or hexagonal ports over `ctx.db`. Its guidance is "plain TS helpers that take `ctx`". A repository layer is viable and has community precedent, but it must stay *thin and index-shaped*, live only inside the transaction (one mutation per use case), and never turn into a generic query builder. The real risks are not reactivity loss, since reads through any helper inside a query remain reactive. The risks are: (a) losing index usage, (b) splitting one use case across multiple transactions via `runQuery`/`runMutation`, and (c) hiding authorization or bandwidth costs.

### Cited Findings
- **Official stance.** Keep logic in plain TS modules (`convex/model`) so exported functions are thin wrappers. — [Best Practices](https://docs.convex.dev/understanding/best-practices/). "Build server-side abstractions with plain code", for example auth wrappers or ORM-like helpers, since Convex is "just code". — [Zen of Convex](https://docs.convex.dev/understanding/zen)
- **Community.** A Discord user shared a repository pattern for Convex models, with no clear consensus in the replies ([Discord thread](https://discord-questions.convex.dev/m/1208481381378818049)). A Discord comment notes that putting authorization in DB helper functions "prevents you from being able to use things like query/mutation wrappers" ([Discord](https://discord-questions.convex.dev/m/1319616524750819329)). Community skill guides apply DDD/hexagonal layouts to Convex with repository interfaces and adapters ([Smithery: convex-patterns](https://smithery.ai/skills/JasonDocton/convex-patterns)). *(These are lower-credibility community sources.)*
- **Code organization pattern (Ian Macartney, Convex).** Define functions in nested files and re-export them from top-level modules to keep the `api` surface flat, at the cost of an extra hop when jumping to definitions. — [ianmacartney/code-organization-pattern](https://github.com/ianmacartney/code-organization-pattern)
- **Community advice.** Use one file per logical entity, so that all writes to a table go through one set of functions. A16z's ai-town is cited as an example of splitting a schema. — [Discord](https://discord-questions.convex.dev/m/1319616524750819329) (via search summary)
- **Custom functions author.** Avoid deep wrapper stacks, keep customization "obvious and discoverable", and keep type safety the default. — [Stack: Custom Functions](https://stack.convex.dev/custom-functions)
- **Authorization article.** Start at the endpoints and "move outward, creating abstractions as you go based on concrete needs". — [Stack: Authorization](https://stack.convex.dev/authorization)
- **CRUD generator.** The convex-helpers README recommends using `crud` only "for prototyping or" internal functions, "unless you add Row Level Security". — [convex-helpers README](https://raw.githubusercontent.com/get-convex/convex-helpers/main/README.md)
- **Transaction boundaries.** Each `ctx.runQuery`/`runMutation` is a separate transaction. — [Best Practices](https://docs.convex.dev/understanding/best-practices/)

### Inferences
**Where the guidance supports, contradicts, or requires adapting LendLoop's layering:**

| LendLoop choice | Convex guidance | Verdict |
|---|---|---|
| `presentation/` is the only place exporting functions, and stays thin | "thin wrappers + model/ helpers" | **Supported.** Enforce it with `no-restricted-imports`. |
| `domain/` is pure TS with no Convex imports | Plain TS helpers; domain logic is testable | **Supported.** Get `Clock` and time from args, not `Date.now()`, in queries. |
| `application/` use cases + ports | Not official, but "plain code abstractions" is encouraged | **Adapt.** One use case equals one mutation or query transaction. Construct repos per call from `ctx` (`makeRepos(ctx)`), never as globals. Use cases are synchronous-transaction-scoped. |
| Generic repository interfaces | Indexes over `.filter`, bounded collect | **Adapt.** Make port methods intention-revealing and index-backed. No `findAll(predicate)`, no generic `Specification` objects. Return bounded or paginated results (`PaginationResult`). |
| Repos via `ctx.runQuery`/`runMutation` | Discouraged inside queries/mutations, and separate transactions from actions | **Contradicted.** Repos must call `ctx.db` directly. |
| Actions as use cases (outbox delivery, n8n client) | Actions sparingly; actions → one internal mutation | **Supported**, if actions only do I/O and delegate state changes to a single internal mutation. |
| `EventPublisher` port | Mutations cannot have side effects; scheduling is transactional | **Adapt.** The publisher implementation writes the outbox and schedules. It never fetches. |
| RLS everywhere | RLS is a fallback | **Optional.** Primary checks belong in custom builders and domain policy functions. |
| Domain entities mapped from and to `Doc<>` | No guidance | **Pragmatic.** Keep mapping trivial. Consider letting domain types be plain interfaces that `Doc<"loans">` structurally satisfies, to avoid mapper boilerplate. Keep `Id<"tools">` as an opaque branded string in the domain (`type ToolId = string & {__brand}`). |

- **Reactivity.** Queries remain reactive through any helper depth, because subscriptions track the read set of `ctx.db` calls. So a repository layer does not break reactivity, as long as reads go through `ctx.db` within the query and not through actions or `fetch`. *(This is an inference from the sync-engine model described in the [Zen of Convex](https://docs.convex.dev/understanding/zen). No doc explicitly states "helpers preserve reactivity".)*
- **Folder layout.** Convex derives `api.*` paths from file paths, so `api.presentation.loans.request` is the client-facing name. Either accept the `presentation.` prefix, or follow Ian Macartney's pattern and re-export from top-level `convex/loans.ts`. The former is simpler. Files in `domain/`, `application/` and `infrastructure/` export no Convex functions, so they add nothing to `api`.
- **Keep the pragmatism.** Adding abstraction cost to trivial reads, such as `getMyProfile`, isn't worth it. Allow presentation queries to call a read-model helper in `infrastructure/` directly (a CQRS-lite exception), and reserve full use-case + port flows for commands with business rules: request, approve or return a loan, and admin moderation.

### Gaps
- No official Convex article was found that explicitly evaluates the repository pattern or Clean Architecture. The "Scaling to 70 modules" Stack/DEV article timed out and could not be read. A credible general-purpose post on Clean Architecture applied to BaaS or serverless backends was not retrieved in this pass.
