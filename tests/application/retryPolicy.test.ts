import { describe, expect, it } from "vitest";
import { MAX_ATTEMPTS, MAX_DELAY_MS, backoffMs, decide, parseRetryAfter } from "../../convex/application/delivery/retryPolicy";

const res = (status: number, retryAfterSeconds?: number) => ({ kind: "response" as const, status, retryAfterSeconds });

describe("retry policy", () => {
  it("2xx is delivered", () => {
    expect(decide(res(200), 1, 0.5)).toEqual({ action: "delivered" });
    expect(decide(res(204), 3, 0.5)).toEqual({ action: "delivered" });
  });

  it.each([408, 429, 500, 502, 503, 504])("%i is retried", (status) => {
    expect(decide(res(status), 1, 0.5).action).toBe("retry");
  });

  it("network errors and missing config are retried", () => {
    expect(decide({ kind: "network", message: "ECONNREFUSED" }, 1, 0.5).action).toBe("retry");
    expect(decide({ kind: "not_configured" }, 1, 0.5).action).toBe("retry");
  });

  it.each([301, 400, 401, 403, 404, 410, 422])("%i fails at once (retrying can't fix it)", (status) => {
    expect(decide(res(status), 1, 0.5).action).toBe("fail");
  });

  it("gives up after MAX_ATTEMPTS", () => {
    expect(decide(res(503), MAX_ATTEMPTS - 1, 0.5).action).toBe("retry");
    expect(decide(res(503), MAX_ATTEMPTS, 0.5)).toMatchObject({ action: "fail", error: expect.stringContaining("gave up") });
  });

  it("full jitter: grows exponentially, capped, never zero", () => {
    expect(backoffMs(1, 0.999)).toBeLessThan(30_000);
    expect(backoffMs(3, 0.999)).toBeGreaterThan(100_000);
    expect(backoffMs(30, 0.999)).toBeLessThanOrEqual(MAX_DELAY_MS);
    expect(backoffMs(1, 0)).toBe(1_000);
  });

  it("honours Retry-After when it asks for longer", () => {
    expect(decide(res(429, 600), 1, 0.1)).toMatchObject({ action: "retry", delayMs: 600_000 });
    expect(parseRetryAfter("120", 0)).toBe(120);
    expect(parseRetryAfter(new Date(90_000).toUTCString(), 0)).toBe(90);
    expect(parseRetryAfter("soon", 0)).toBeUndefined();
  });
});
