/**
 * When to retry a delivery to n8n, and how long to wait (PLAN.md §3.3).
 * Pure: the action reports what happened, this decides what to do next.
 */

export const MAX_ATTEMPTS = 8;
export const BASE_DELAY_MS = 30_000;
export const MAX_DELAY_MS = 60 * 60_000;
export const LEASE_MS = 60_000;
export const REQUEST_TIMEOUT_MS = 20_000;

export type AttemptResult =
  | { kind: "response"; status: number; retryAfterSeconds?: number }
  | { kind: "network"; message: string }
  /** N8N_WEBHOOK_URL or the signing secret isn't set: retried, so setting them later recovers. */
  | { kind: "not_configured" };

export type Decision =
  | { action: "delivered" }
  | { action: "retry"; delayMs: number; error: string }
  | { action: "fail"; error: string };

const RETRYABLE = new Set([408, 429]);

function describe(result: AttemptResult): string {
  switch (result.kind) {
    case "response":
      return result.status === 410 ? "Endpoint gone (410): check N8N_WEBHOOK_URL" : `HTTP ${result.status}`;
    case "network":
      return `Network error: ${result.message.slice(0, 200)}`;
    case "not_configured":
      return "Not configured: set N8N_WEBHOOK_URL and N8N_INBOUND_SECRET";
  }
}

/** Full jitter (AWS): a random delay up to an exponentially growing cap, so retries don't arrive in waves. */
export function backoffMs(attempt: number, random: number): number {
  const cap = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempt - 1));
  return Math.max(1_000, Math.floor(random * cap));
}

/**
 * `attempts` counts this attempt (1 on the first try).
 * 2xx → delivered. 408/429/5xx/network/not configured → retry until MAX_ATTEMPTS.
 * 3xx and other 4xx → fail now: retrying a bad request or a wrong signature won't fix it.
 */
export function decide(result: AttemptResult, attempts: number, random: number): Decision {
  const retryable =
    result.kind !== "response" || RETRYABLE.has(result.status) || (result.status >= 500 && result.status <= 599);

  if (result.kind === "response" && result.status >= 200 && result.status <= 299) return { action: "delivered" };
  if (!retryable) return { action: "fail", error: describe(result) };
  if (attempts >= MAX_ATTEMPTS) return { action: "fail", error: `${describe(result)} (gave up after ${attempts} attempts)` };

  let delayMs = backoffMs(attempts, random);
  if (result.kind === "response" && result.retryAfterSeconds !== undefined) {
    delayMs = Math.min(MAX_DELAY_MS, Math.max(delayMs, result.retryAfterSeconds * 1000));
  }
  return { action: "retry", delayMs, error: describe(result) };
}

/** Parses Retry-After (seconds or an HTTP date). */
export function parseRetryAfter(header: string | null, nowMs: number): number | undefined {
  if (!header) return undefined;
  if (/^\d+$/.test(header.trim())) return Number(header.trim());
  const at = Date.parse(header);
  return Number.isNaN(at) ? undefined : Math.max(0, Math.round((at - nowMs) / 1000));
}
