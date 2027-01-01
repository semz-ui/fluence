import { describe, expect, it, vi } from "vitest";
import { convexTokenRequest, getConvexServerToken } from "../../lib/convexServerToken";

describe("convexTokenRequest", () => {
  it("uses the session token when Clerk's native integration set aud=convex", () => {
    expect(convexTokenRequest({ aud: "convex" })).toEqual({});
  });

  it("accepts aud as an array containing convex", () => {
    expect(convexTokenRequest({ aud: ["other", "convex"] })).toEqual({});
  });

  it("falls back to the convex JWT template otherwise", () => {
    expect(convexTokenRequest({})).toEqual({ template: "convex" });
    expect(convexTokenRequest({ aud: "other" })).toEqual({ template: "convex" });
    expect(convexTokenRequest(null)).toEqual({ template: "convex" });
  });
});

describe("getConvexServerToken", () => {
  it("passes the right request to Clerk and returns the token", async () => {
    const getToken = vi.fn().mockResolvedValue("jwt");
    await expect(getConvexServerToken({ sessionClaims: { aud: "convex" }, getToken })).resolves.toBe("jwt");
    expect(getToken).toHaveBeenCalledWith({});
  });

  it("returns undefined when Clerk throws (e.g. no convex template)", async () => {
    const getToken = vi.fn().mockRejectedValue(new Error("No JWT template exists with name: convex"));
    await expect(getConvexServerToken({ sessionClaims: {}, getToken })).resolves.toBeUndefined();
  });

  it("returns undefined when Clerk has no token", async () => {
    const getToken = vi.fn().mockResolvedValue(null);
    await expect(getConvexServerToken({ sessionClaims: {}, getToken })).resolves.toBeUndefined();
  });
});
