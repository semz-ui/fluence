# Integration Security & Reliability: Convex ⇄ self-hosted n8n webhooks (LendLoop)

Researched 2026-12-30. Version note: n8n docs now refer to **n8n 3.x** (e.g. "from n8n 3.0", "2.50.7 and 3.7.0"), so 2.x is no longer the newest major line. Behaviour that differs between versions is flagged inline.

## 1. Webhook signing standards: what to sign, headers, tolerance, rotation, raw body. Should we adopt Standard Webhooks?

### Takeaway
The current design (HMAC-SHA256 over `timestamp + "." + rawBody`, 5-minute window, constant-time compare) matches Stripe and Slack. It has two gaps against the Standard Webhooks spec: the **event ID is not covered by the signature**, and there is **no multi-signature header for secret rotation**. Adopting the Standard Webhooks format (`webhook-id`, `webhook-timestamp`, `webhook-signature: v1,<base64>`, signed content `id.timestamp.body`) fixes both, costs almost nothing, and gives a recognisable standard to point to. A third requirement follows from how Stripe signs retries: **sign at send time, not at enqueue time**.

### Cited Findings
- **Standard Webhooks headers:** `webhook-id` (unique per event and the same across retries), `webhook-timestamp` (integer Unix seconds), and `webhook-signature` (a space-delimited list of signatures) — [Standard Webhooks spec](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- **Standard Webhooks symmetric signed content** is `msg_id.timestamp.payload`. The signature is `v1,` + base64(HMAC-SHA256) keyed with the base64-decoded secret. Secrets are `whsec_` + base64 of 24–64 random bytes. There is also an asymmetric `v2a` (ed25519) scheme — [Standard Webhooks spec](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- **Standard Webhooks tolerance:** the spec requires the timestamp to be "within some allowable tolerance" but gives no number — [Standard Webhooks spec](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- **Standard Webhooks rotation:** the header can carry several signatures (old and new key), and the consumer accepts the request if any one verifies — [Standard Webhooks spec](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- **Standard Webhooks raw body:** the payload must be byte-for-byte what was signed. Consumers must not parse and re-serialize before verifying. Symmetric signatures must be compared in constant time — [Standard Webhooks spec](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- **Stripe header format:** `Stripe-Signature: t=<unix>,v1=<hex HMAC-SHA256>[,v1=...]`. The signed payload is `timestamp + "." + raw body`. Only `v1` is valid; other schemes must be ignored to prevent downgrade. Parsers must accept unknown entries (Stripe now adds unsigned debug entries `secret=`, `destination=`, `payload=`, which must never be used for verification) — [Stripe webhooks](https://docs.stripe.com/webhooks)
- **Stripe tolerance:** the libraries default to a **5-minute** tolerance. "Don't use a tolerance value of 0" because it disables the recency check. Stripe recommends NTP time sync — [Stripe webhooks](https://docs.stripe.com/webhooks)
- **Stripe retries are re-signed:** "If Stripe retries an event … we generate a new signature and timestamp for the new delivery attempt" — [Stripe webhooks](https://docs.stripe.com/webhooks)
- **Stripe secret rolling:** the old secret can stay valid for up to 7 days, and during that window Stripe sends one `v1` signature per active secret. Stripe recommends rolling periodically and whenever compromise is suspected — [Stripe webhooks](https://docs.stripe.com/webhooks)
- **Stripe raw body:** "Any manipulation to the raw body of the request causes the verification to fail" — [Stripe webhooks](https://docs.stripe.com/webhooks)
- **GitHub:** `X-Hub-Signature-256: sha256=<hex HMAC-SHA256 of body>`. The legacy `X-Hub-Signature` uses SHA-1. No timestamp or replay protection is described. GitHub recommends constant-time compare (e.g. Node `crypto.timingSafeEqual`), treating the payload as UTF-8, and not letting proxies modify the body — [GitHub docs](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries)
- **Slack:** the base string is `v0:<timestamp>:<raw body>`. Headers are `X-Slack-Signature` (`v0=<hex>`) and `X-Slack-Request-Timestamp`. Requests older than **5 minutes** are rejected. Slack requires the raw body before JSON/form parsing and an HMAC compare function — [Slack docs](https://docs.slack.dev/authentication/verifying-requests-from-slack)

### Inferences
- **Bind the event ID into the MAC.** In the current scheme `X-LendLoop-Event-Id` is unsigned. Anyone who captures one valid request can change the event-id header within the 5-minute window and get past an event-ID dedupe check. Signing `id.timestamp.body` (Standard Webhooks) closes this. Alternatively, put the event ID inside the signed body and dedupe on the body field.
- **Recommendation: adopt Standard Webhooks wire format in both directions.**
  - Headers: `webhook-id`, `webhook-timestamp`, `webhook-signature: v1,<b64>`.
  - Keep 300 s tolerance, which matches the Stripe and Slack defaults.
  - Verifiers must accept a space-separated list of signatures so rotation needs no downtime.
  - Keep a separate secret per direction (already in the design).
  - Name the secrets in `whsec_` format.
  - An optional `x-lendloop-` prefix is cosmetic. Standard names make the design self-documenting.
- **Outbox delivery must compute timestamp and signature per attempt**, as Stripe does. If the signature were computed when the outbox row is written, any retry after more than 5 minutes (which exponential backoff guarantees) would be rejected as a replay.
- **Raw-body pitfall for n8n → Convex:** in a Convex HTTP action, read `await request.text()` (or `arrayBuffer()`) **once**, verify the signature, then `JSON.parse`. Do not call `request.json()` first.
- **Raw-body pitfall for Convex → n8n:** see §4. Use the Webhook node's Raw Body option rather than `JSON.stringify($json.body)`. A V8 parse/stringify round-trip is not guaranteed to reproduce the original bytes: whitespace, `\u` escapes, integer-like key reordering and number formatting can all change.
- Hex vs base64 doesn't matter for security. Base64 is only needed to match Standard Webhooks.

### Gaps
- The Standard Webhooks spec deliberately gives no numeric tolerance. The 5-minute figure comes from Stripe and Slack.
- I did not fetch the Svix documentation separately. Svix is the main implementer of Standard Webhooks, but the spec page above is the primary source.

## 2. Replay protection, idempotency and at-least-once delivery

### Takeaway
Treat both directions as **at-least-once**: deduplicate on a stable event ID at the receiver, and make business writes idempotent on a semantic key. The timestamp window limits replays to 5 minutes, and the dedupe store covers everything inside that window plus legitimate retries.

`loanId:YYYY-MM-DD` is a good **semantic** key for "at most one reminder per loan per day". It should sit alongside a random per-event ID, not replace it.

### Cited Findings
- Standard Webhooks: use `webhook-id` as the idempotency key. The spec's example stores seen IDs (e.g. in Redis) for about 5 minutes, matching the tolerance window — [Standard Webhooks spec](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- **Stripe on duplicates and ordering:**
  - Endpoints "might occasionally receive the same event more than once". Log processed event IDs and skip ones already logged.
  - Sometimes two distinct events are generated, so also dedupe on object ID + event type.
  - Ordering is not guaranteed. Do not use the `created` timestamp for ordering or dedupe; track event IDs instead.
  - [Stripe webhooks](https://docs.stripe.com/webhooks)
- **IETF `Idempotency-Key` header:**
  - Status: `draft-ietf-httpapi-idempotency-key-header-09` (21 Nov 2026, expires 25 May 2027). Still an Internet-Draft, Standards Track intended.
  - The value is an RFC 9651 Structured Field String. A UUID or similar random value is recommended.
  - Servers should publish an expiry policy and may store a fingerprint of the request payload.
  - Error codes: **400** for a missing key, **409** when a retry arrives while the original is still processing, **422** when a key is reused with a different payload.
  - Security considerations: validate the key format; low-entropy keys let attackers guess other clients' keys; use a composite key that includes client-specific attributes.
  - [IETF draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/)
- Convex HTTP actions "are not retried automatically", so the caller (n8n) must handle errors and retry — [Convex HTTP actions](https://docs.convex.dev/functions/http-actions)

### Inferences
- **Two keys, two jobs:**
  1. `eventId` (UUIDv4/v7, signed, stable across retries) is for delivery dedupe. Store it in a Convex `processedWebhookEvents` table indexed by `eventId`.
  2. `reminderKey = loanId + ":" + dateInFixedTZ` is for business idempotency. Store it as a uniquely indexed field on a `reminders` table, or as `lastReminderDate` on the loan.
- **Atomic check-and-write in Convex.** Convex mutations are transactional, so "look up key → insert if absent → update loan" in one mutation is race-safe. That makes the write-back idempotent even if n8n retries concurrently. This relies on Convex's documented serializable mutations; I did not re-fetch that doc here.
- **Follow the draft's semantics for write-back responses:**
  - same key, same payload → return 200 with the original result;
  - same key, different payload (e.g. a different `status`) → 422;
  - in flight → 409, which is unlikely in Convex.
  - n8n's retry logic should treat 2xx as done and should **not** retry 4xx other than 409/429.
- **Fix the date's timezone.** Pick UTC or a configured community timezone. Otherwise a run near midnight can produce two keys for the same day, or skip one.
- Keep dedupe rows longer than the full outbox retry horizon (e.g. 7 days), not only 5 minutes. Retries of the same `eventId` arrive across hours, each with a fresh timestamp.
- For Convex → n8n, n8n has no built-in dedupe store. Options:
  1. Make n8n's side effect idempotent by having n8n call back to Convex: "mark notification sent for eventId", and skip if already sent.
  2. Accept rare duplicate notifications.

  For a notification, option 2 plus Convex-side outbox status is usually acceptable. Document the choice.

### Gaps
- I did not fetch Stripe's idempotency blog post ("Designing robust and predictable APIs with idempotency"). The IETF draft covers the same ground authoritatively.

## 3. Transactional outbox, retries with backoff and jitter, dead letters

### Takeaway
The design follows the standard pattern:
- the outbox row is written in the **same Convex mutation** as the borrow-request change;
- a scheduled action relays it;
- retries use exponential backoff and **jitter**;
- delivery is finite, and a row that exhausts its attempts goes to a dead/`failed` state and raises an alert.

What is still needed is explicit HTTP-status handling and a timeout.

### Cited Findings
- **Standard Webhooks retry guidance:**
  - Retry over days with exponential backoff **plus random jitter**. Example schedule: immediately, 5 s, 5 m, 30 m, 2 h, 5 h, 10 h, 14 h, 20 h, 24 h (about 75.5 h total).
  - On long failure, notify through another channel or disable the endpoint.
  - [Standard Webhooks spec](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- **Standard Webhooks status-code handling:**
  - 2xx = success.
  - **3xx = failure** (do not follow redirects).
  - **410 = disable the endpoint.**
  - 429/502/504 = throttle; honour `Retry-After`.
  - Request timeout of about **15–30 s**.
  - Payloads ideally under about **20 KB**.
  - [Standard Webhooks spec](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- Stripe retries live-mode events for up to **3 days** with exponential backoff and also treats 3xx as failure — [Stripe webhooks](https://docs.stripe.com/webhooks)
- Stripe advises receivers to return 2xx quickly, before complex logic, and to process asynchronously with a queue — [Stripe webhooks](https://docs.stripe.com/webhooks)

### Inferences
- **Outbox row schema:** `{eventId, type, payload (minimised), status: pending|delivering|delivered|failed, attempts, nextAttemptAt, lastError, lastStatus}`.
- **Relay behaviour:** the scheduled action picks rows where `nextAttemptAt <= now` and signs fresh (§1). On failure it sets `nextAttemptAt = now + random(0, min(cap, base·2^attempt))`, which is AWS-style "full jitter".
- **After N attempts** (e.g. 8–10 over about 24 h, which is enough for a demo), set `failed` and surface the row: an admin view or a log or alert. That is the dead-letter queue, so nothing fails silently.
- **Poison messages:** a 4xx other than 408/409/429 means the request will never succeed. Mark it `failed` immediately instead of retrying.
- **Avoid double-send from concurrent relays:** claim the row with a mutation (`pending → delivering` plus a lease timestamp) before the HTTP call. Convex actions can't be transactional with HTTP calls, so delivery stays at-least-once.
- **Ordering:** for status changes on the same request, include `requestId` and a monotonic `version` or `statusChangedAt` in the payload so n8n (or the recipient) can ignore stale updates. Webhook ordering is not guaranteed, per Stripe.

### Gaps
- **AWS jitter article:** the post at https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/ did not render when fetched. From memory and unverified in this session: it compares "Full Jitter" `sleep = random(0, min(cap, base·2^attempt))`, "Equal Jitter" and "Decorrelated Jitter", and concludes Full Jitter (and Decorrelated) beat no-jitter. The report writer should cite this cautiously or re-verify.
- **microservices.io:** the outbox page timed out when fetched. The pattern description above is standard (Chris Richardson: write the message to an outbox table in the same DB transaction; a relay publishes it; consumers must be idempotent because the relay may publish more than once) but is **not verified from that page in this session**.

## 4. n8n capabilities and limitations: verifying and signing HMAC, secrets, retries, error workflows, exports, hardening

### Takeaway
The biggest actionable change is to **drop `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`**. n8n 2.0 made blocking the default for security reasons, and the **Crypto node's Hmac action reads its secret from an n8n Crypto credential**. HMAC secrets can therefore live in encrypted n8n credentials, which the brief explicitly allows, instead of `$env`.

The suggested verification chain:
1. Webhook node with Raw Body.
2. Crypto node (Hmac, credential-backed) computes the expected signature.
3. A small Code node does only `timingSafeEqual(expected, received)` plus the timestamp check. It never sees the secret.
4. Respond to Webhook returns 401 or 2xx.

Use an Error Trigger workflow, node-level Retry On Fail, and execution-data pruning to cover reliability and PII.

### Cited Findings

**Webhook node**
- Authentication options are **Basic, Header, JWT** (via Webhook credentials), **n8n User Auth (OAuth2)**, and **None**. There is **no built-in HMAC verification**. From node version 2.3 the auth header value is shown as `**hidden**` in output — [n8n Webhook node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/)
- Response modes:
  - **Immediately** ("Workflow got started").
  - **When Last Node Finishes**.
  - **Using 'Respond to Webhook' Node**.
  - **Streaming** (node version 2.1+).

  Options include **Raw Body**, **IP(s) Allowlist** (403 for other IPs), Allowed Origins (CORS, default `*`), Ignore Bots, Response Code and Headers. **Only Run If** is an expression on `$json`, and **non-matching requests get a 200 without an execution**. Test URLs (editor listening) and production URLs (published workflow) differ. The maximum payload is 16 MB (`N8N_PAYLOAD_SIZE_MAX`) — [n8n Webhook node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/)

**Crypto node**
- Actions: Decrypt, Encrypt, Generate, Hash, **Hmac**, Sign.
- Hmac supports SHA256, SHA384, SHA512, SHA3-* and MD5, with **HEX or BASE64** output. Input can be a value or a **binary property**.
- "This action uses the **Hmac Secret from your Crypto credentials**."
- There is no verify action.
- [n8n Crypto node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.crypto/)

**n8n 2.0 security defaults**
- `N8N_BLOCK_ENV_ACCESS_IN_NODE` now defaults to **true**. Docs: set false to restore access, "but use credentials for sensitive data".
- Task runners are enabled by default for all Code node executions.
- `$evaluateExpression()` is blocked in the Code node.
- ExecuteCommand and LocalFileTrigger nodes are disabled via `NODES_EXCLUDE`.
- `N8N_RESTRICT_FILE_ACCESS_TO` defaults to `~/.n8n-files`.
- OAuth callbacks require auth.
- Settings files must be `0600`.
- MySQL/MariaDB support is dropped (Postgres is fine).
- **Publish/Unpublish** replaces Activate.
- The `n8nio/n8n` image no longer contains the external runner; use `n8nio/runners`.
- [n8n 2.0 breaking changes](https://docs.n8n.io/2-0-breaking-changes)

**Security environment variables**
- `N8N_BLOCK_ENV_ACCESS_IN_NODE` (default true; only the exact string `false` unblocks).
- `N8N_BLOCK_FILE_ACCESS_TO_N8N_FILES` (true).
- `N8N_SECURE_COOKIE` (true).
- `N8N_SAMESITE_COOKIE` (lax).
- `N8N_MFA_ENFORCED_ENABLED`.
- `N8N_CONTENT_SECURITY_POLICY`: no policy before 3.0, a strict default from 3.0.
- `N8N_DATA_REDACTION_ENFORCEMENT_SCOPE`: Enterprise, from 2.50.7 / 3.7.0.
- [n8n security env vars](https://docs.n8n.io/hosting/configuration/environment-variables/security/)

**Task runners**
- **Internal mode** runs a child process with the same uid as n8n. It is "insecure by design" and **deprecated from n8n 3.0**.
- **External mode** (`n8nio/runners` sidecar, `N8N_RUNNERS_MODE=external`, shared `N8N_RUNNERS_AUTH_TOKEN`) is recommended for production. It requires n8n ≥ 1.111.0 and matching image versions.
- Runners are "the only isolation layer" between user code and the database, encryption key, credentials and environment variables.
- `NODE_FUNCTION_ALLOW_BUILTIN` and `NODE_FUNCTION_ALLOW_EXTERNAL` go in the launcher's `env-overrides`. The default launcher configuration is "locked down". Environment variables reach runners only via the launcher's `allowed-env`.
- [n8n task runners](https://docs.n8n.io/hosting/configuration/task-runners/)

**Enabling `crypto` in the Code node**
- Set `NODE_FUNCTION_ALLOW_BUILTIN=crypto` (or `*`). With task runners, set it on the runner, not the main instance — [n8n docs: modules in Code node](https://docs.n8n.io/hosting/configuration/configuration-examples/modules-in-code-node)
- Community reports, unofficial: a restart (not a full stop/start) didn't apply the change; one user saw `crypto` fail only on webhook-triggered runs — [n8n community thread](https://community.n8n.io/t/cannot-find-module-crypto-when-using-webhook/100293)
- Community report: someone set `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` on the main container and still got "access to env vars denied" in Code nodes running on runners — a single user's report, unconfirmed (surfaced via search, [n8n 2.0 breaking changes](https://docs.n8n.io/2-0-breaking-changes) context)

**External secrets**
- Providers: Vault, AWS Secrets Manager, Azure Key Vault, GCP Secret Manager, 1Password Connect, Infisical (≥ 2.26.0).
- **Enterprise plan only.**
- Syntax `{{ $secrets.<vault>.<name> }}`, which "only resolve[s] in credential fields".
- [n8n external secrets](https://docs.n8n.io/external-secrets/)

**Error handling**
- An error workflow must start with the **Error Trigger**. It is set per workflow in **Settings → Error workflow**, and one error workflow can serve many workflows.
- It receives `execution.{id,url,error,lastNodeExecuted,mode,retryOf}` and `workflow.{id,name}`. If the **trigger** node failed, there is no execution id/url and the data is under `trigger{}`.
- The **Stop and Error** node forces a failure so the error workflow fires.
- [n8n error handling](https://docs.n8n.io/flow-logic/error-handling/)
- Node settings: **Retry On Fail**, **Always Output Data** (risk of infinite loops on IF), **Execute Once**, and **On Error**: Stop Workflow / Continue / Continue (using error output) — [n8n node settings](https://docs.n8n.io/workflows/components/nodes/)

**Export**
- Exported workflow JSON contains **credential names and IDs** (not secret values). HTTP Request nodes imported from cURL may embed auth headers. n8n warns to "remove or anonymize" before sharing.
- Import from URL was removed in n8n 3.0.
- The new `n8n-cli package` (`.n8np`) is in preview.
- [n8n export/import](https://docs.n8n.io/workflows/export-import/)

**Execution data**
- `EXECUTIONS_DATA_SAVE_ON_ERROR`, `_ON_SUCCESS`, `_ON_PROGRESS` and `_MANUAL_EXECUTIONS` are available. These can also be set per workflow.
- Pruning is on by default (`EXECUTIONS_DATA_PRUNE`), with `EXECUTIONS_DATA_MAX_AGE` = 336 h (14 days) and `EXECUTIONS_DATA_PRUNE_MAX_COUNT` = 10,000.
- [n8n execution data](https://docs.n8n.io/hosting/scaling/execution-data/)

### Inferences

**Why drop `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`.** With it set to false, any workflow editor can read the **entire n8n process environment** via `$env`. In this compose setup that likely includes `DB_POSTGRESDB_PASSWORD` and possibly `N8N_ENCRYPTION_KEY`, which would expose every stored credential. This conflicts with n8n's own 2.0 guidance and with OWASP (§6).

**Recommended n8n design:**
- **Inbound (Convex → n8n):**
  1. Webhook node: POST, Raw Body on, **Respond = Using 'Respond to Webhook' node**. Optionally add **Header Auth** credential as defence-in-depth, a bearer secret that cheaply rejects random internet traffic before HMAC.
  2. Set/Code node: build the signed string `{{id}}.{{timestamp}}.{{rawBodyString}}`.
  3. Crypto node, **Hmac SHA256 BASE64**, credential "LendLoop inbound HMAC".
  4. Code node (runner, `NODE_FUNCTION_ALLOW_BUILTIN=crypto`): parse the `webhook-signature` list, run `crypto.timingSafeEqual` against each `v1,` entry, and check `|now − ts| ≤ 300`. The secret never enters the Code node.
  5. IF node: invalid → Respond 401 (+ Stop and Error, if you want failures logged). Valid → continue.
- **Don't use "Only Run If" for signature checks.** It returns **200** on mismatch, so Convex's outbox would mark forged or invalid deliveries as delivered and real config errors would be silently swallowed.
- **Response timing:** respond 2xx **after** the notification is sent, keeping total time well under a 15–30 s sender timeout. Convex's outbox retry then covers n8n-side failures end to end. If the send is slow, respond 202 after verification instead, and rely on the error workflow plus Retry On Fail for the remainder.
- **Outbound (n8n → Convex write-back):**
  - Crypto node Hmac with a **separate** "LendLoop outbound HMAC" credential over `id.ts.body`, then an HTTP Request node with those headers.
  - Build the body string once in a Set node and send that exact string as a raw body, so the signed bytes equal the sent bytes.
  - Enable **Retry On Fail** (e.g. 3–5 tries with a wait) on the HTTP Request node. Because the Convex endpoint is idempotent, retries are safe.
- **Constant-time compare caveat:** if a Code node is not possible, comparing in an IF node is not constant-time. Over a tunnelled network the practical timing-attack risk is low, but it is a documented best-practice deviation (Stripe, GitHub, Slack, Standard Webhooks all require constant-time). A workaround with no Code node is "double HMAC": HMAC both values with a random key and compare the results. Stating that is enough for an interview submission.
- **Raw Body caveat:** the option stores the body as **binary** data. Getting a UTF-8 string out for concatenation is not described in the fetched docs (see Gaps). An alternative is to HMAC the binary directly (the Crypto node accepts binary input) by having Convex sign only the body, but that moves `id` and `ts` out of the signed content. Instead, put `id` and `ts` **inside the JSON body** as well, sign `body` only, and check the header values equal the body values. That is still binding and simpler in n8n. Accept this as a documented deviation from Standard Webhooks if string extraction proves awkward.
- **Daily-schedule workflow:**
  - Schedule Trigger → HTTP Request (signed GET/POST to Convex `/overdue-loans`).
  - Use a signed **POST** with an empty-JSON body, or sign `id.ts.` with an empty body.
  - Then Split → send reminder (Retry On Fail) → signed write-back per loan, with `reminderKey`.
  - Use **On Error: Continue (using error output)** on the per-loan send, so one bad email doesn't abort the batch. Route errors to a write-back with `status: failed`, then **Stop and Error** at the end if any failed, so the Error Trigger fires.
- **Error workflow:** an Error Trigger that notifies the admin (email/Slack). It should include workflow name, execution URL and `lastNodeExecuted`, and **must not include payload PII**. Assign it to all LendLoop workflows. Optionally also POST a signed "integration error" event to Convex, so failures appear in the app's admin view.
- **Exported workflow JSON in git:** export via UI/CLI. Use credentials only (never Header Auth values typed into HTTP Request headers, never cURL-imported headers), and grep exports for `whsec_` in a pre-commit hook. Credential names in exports are visible, so name them generically.
- **Secret provisioning:** seed credentials via `n8n import:credentials` from a git-ignored file at setup, or create them manually in the UI. Document both in the README.
- **Hardening checklist for the Docker Compose setup:**
  - Set an explicit `N8N_ENCRYPTION_KEY` in `.env` (git-ignored). If it is lost, credentials become unreadable.
  - Use Postgres.
  - Use external task runners (`n8nio/runners` sidecar). Internal mode is deprecated in 3.0.
  - Keep `N8N_BLOCK_ENV_ACCESS_IN_NODE=true`.
  - Keep `N8N_SECURE_COOKIE=true` behind HTTPS.
  - Run owner account and user management with MFA (`N8N_MFA_ENFORCED_ENABLED`).
  - Set `EXECUTIONS_DATA_SAVE_ON_SUCCESS=none` (or per-workflow) for the notification workflows, and keep errors.
  - Pin the n8n image version.
  - Queue mode (Redis + workers) is unnecessary at this scale. Mention it only as a scaling path.

### Gaps
- The node settings page gives no defaults or limits for Retry On Fail **Max Tries / Wait Between Tries**. From memory, unverified: the UI defaults are 3 tries / 1000 ms, and the max is 5 tries / 5000 ms. Verify in the UI.
- **Code node and credentials:** I did not verify from docs whether the Code node can read credentials. It is generally understood that it cannot (no `this.getCredentials` exposure). Treat this as unverified.
- **Raw Body to UTF-8 string:** how to obtain the exact raw body as a UTF-8 string in an expression or Code node when Raw Body is on (e.g. `$binary.data` base64 decode, or `this.helpers.getBinaryDataBuffer`) was not documented on the pages fetched. Test it empirically.
- I did not confirm whether error workflows fire for **manual** executions, or when a node is set to "Continue". The error-handling doc does not say.
- I did not fetch n8n's "securing n8n" / SSL / reverse-proxy docs or `N8N_ENCRYPTION_KEY` docs directly. The hardening items above are inferred from the fetched pages plus general knowledge.

## 5. Exposing local n8n to cloud Convex: tunnels

### Takeaway
A cloud-hosted Convex deployment can only reach a local n8n through a public tunnel. Use a **Cloudflare Quick Tunnel or ngrok for the demo only**, expose **only the webhook path**, and treat the URL as public: anyone who has it can hit it, so the HMAC check is the real gate. IP allowlisting is ineffective behind a tunnel.

### Cited Findings
- Cloudflare Quick Tunnels (`trycloudflare.com`):
  - "for testing and development"; no uptime guarantee;
  - **200 in-flight request limit** (429 above that); no SSE;
  - **random hostname each run**;
  - "**Anyone with the URL can access the service by default**".
  - An optional `--allowed-mail` OTP gate (cloudflared ≥ 2026.9.2) needs an interactive browser, so it **can't be used for machine callers like Convex**.
  - Named Cloudflare Tunnels are recommended for stable or production use.
  - [Cloudflare Quick Tunnels](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/)
- Stripe also suggests ngrok-style tunnels only for testing, and requires public HTTPS endpoints with TLS 1.2+ for real use — [Stripe webhooks](https://docs.stripe.com/webhooks)
- Standard Webhooks: require HTTPS when payloads are sensitive, because signatures authenticate but don't encrypt — [Standard Webhooks spec](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- The n8n Webhook node's IP(s) Allowlist returns 403 for unlisted IPs — [n8n Webhook node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/)

### Inferences
- **Don't expose the n8n editor through the tunnel.** Route only `/webhook/*` (cloudflared ingress rules for a named tunnel; ngrok path restrictions or a reverse proxy otherwise). If the editor UI is reachable publicly, n8n login becomes the only control.
- **Webhook-node IP allowlisting won't work as intended.** Behind a tunnel, n8n sees the tunnel connector or proxy IP, not Convex's. Convex cloud egress IPs are also not something I found published.
- **The Quick Tunnel URL changes on restart.** Store the n8n base URL as a Convex env var (`N8N_WEBHOOK_URL`) and document "update after tunnel restart". Outbox retries absorb the gap.
- **The reverse direction needs no tunnel.** n8n → Convex calls the public `*.convex.site` HTTP action URL.

### Gaps
- I did not fetch ngrok's docs. The Convex egress IP policy was not found.

## 6. Data minimisation, logging and PII retention; OWASP guidance

### Takeaway
- Send **thin-ish payloads**: IDs plus only the fields the notification needs.
- Never put secrets or full user records in webhooks or logs.
- Prune or skip saving n8n execution data that holds PII.
- Enforce authorisation on every Convex HTTP endpoint and query. Webhook endpoints are machine-to-machine, so "signature valid" means "the caller is n8n", not "the caller may touch any loan".

### Cited Findings
- Standard Webhooks on payload styles:
  - **thin payloads** (IDs, maybe change info) improve flexibility and **access auditing**;
  - full payloads save API calls;
  - mixed is fine;
  - keep payloads under about 20 KB.
  - [Standard Webhooks spec](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- Stripe: subscribe only to the event types you need — [Stripe webhooks](https://docs.stripe.com/webhooks)
- n8n stores execution data, including payloads. Pruning defaults are 14 days / 10k executions, and success saving can be turned off. Enterprise data redaction enforcement exists in 2.50.7+/3.7.0+ — [n8n execution data](https://docs.n8n.io/hosting/scaling/execution-data/); [n8n security env vars](https://docs.n8n.io/hosting/configuration/environment-variables/security/)
- **OWASP API Security Top 10 (2023):**
  - API1 BOLA, API2 Broken Authentication, API3 Broken Object Property Level Authorization (excessive data exposure + mass assignment);
  - **API4 Unrestricted Resource Consumption** (incl. paid email/SMS);
  - API5 Broken Function Level Authorization, API6 Sensitive Business Flows;
  - **API7 SSRF**;
  - API8 Security Misconfiguration, API9 Improper Inventory Management;
  - **API10 Unsafe Consumption of APIs** (over-trusting data from integrated services).
  - [OWASP API Top 10 2023](https://api-security.owasp.org/editions/2023/en/0x11-t10)
- Standard Webhooks on SSRF: route outbound webhook calls through a filtering proxy (e.g. Smokescreen) that blocks internal IPs, and isolate webhook workers — [Standard Webhooks spec](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md)
- **OWASP Secrets Management Cheat Sheet:**
  - Avoid environment variables where feasible: they "risk exposure through process listing, child-process inheritance, crash dumps". Prefer mounted files or injection.
  - Never bake secrets into Docker `ENV`/`ARG`.
  - Least privilege.
  - Rotation automated and **immediate on suspected compromise**.
  - Secrets must "never be logged".
  - Secret scanning in pre-commit/IDE.
  - Separate dev and prod secrets.
  - [OWASP Secrets Management CS](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)

### Inferences
- **Payload for `borrowRequest.statusChanged`:** `{eventId, type, occurredAt, requestId, status, version, recipient: {userId, displayName, email}, tool: {id, name}, dueDate?}`.
  - Omit addresses, phone numbers, the other party's email (unless the message needs it), notes and auth IDs.
  - Choosing "recipient-resolved" fields in Convex keeps decision logic (who to notify) in the backend. That fits Clean Architecture: n8n is a dumb delivery adapter.
- **Overdue-loans endpoint (API3/API1):**
  - Return only `loanId`, borrower `displayName`/`email`, `toolName`, `dueDate`, `daysOverdue` and `reminderKey`.
  - Scope by HMAC caller identity. It is machine-only, so do not reuse user-facing queries.
  - Reject unsigned calls with 401, and apply a max page size (API4).
- **Write-back endpoint (API1/API5):**
  - Accept only `{reminderKey, loanId, status, sentAt, error?}`.
  - Validate that `loanId` exists and is actually overdue and that the key matches the loan/date. **Never let the payload set arbitrary loan fields** (mass assignment, API3).
  - Validate with Convex validators or Zod.
- **API10 applies to Convex consuming n8n.** Treat n8n's write-back as untrusted input even after the signature check: schema-validate it and bound string lengths.
- **SSRF:** the n8n target URL should come only from server-side env (`N8N_WEBHOOK_URL`), never from user input. In that case SSRF risk is minimal, and a filtering proxy isn't needed at this scale.
- **API4 / cost:** rate-limit or batch reminders, e.g. at most one reminder per loan per day. The `reminderKey` enforces this.
- **Logging:**
  - Log `eventId`, type, attempt, status code and latency on both sides.
  - Never log headers containing signatures or secrets, or full bodies containing emails.
  - n8n's Webhook node already hides auth header values (node version 2.3+).
- **Env vars vs OWASP:** OWASP discourages env vars, but on Convex they are the platform's only secret mechanism, and they are encrypted and not exposed to clients. For n8n, credentials (encrypted with `N8N_ENCRYPTION_KEY`) are closer to OWASP's guidance than `$env`.
- **Rotation runbook:**
  1. Add the new secret in Convex as `..._NEXT`.
  2. Sender signs with both and emits two `v1,` signatures.
  3. Update the n8n credential.
  4. Remove the old secret.

  Multi-signature headers (§1) make this zero-downtime.

### Gaps
- I did not fetch GDPR Art. 5(1)(c) text or the OWASP Logging Cheat Sheet directly. "Data minimisation: adequate, relevant and limited to what is necessary" is the standard wording of GDPR Art. 5(1)(c), but it was not re-verified this session.
- I did not verify whether Convex's default (non-Node) runtime exposes `crypto.subtle` for HMAC: the HTTP actions page is silent. Using `"use node"` actions, or verifying `crypto.subtle` support in Convex's runtime docs, is required before implementation. My belief is that it is supported, but this is unverified here.
