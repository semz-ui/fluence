import { describe, expect, it } from "vitest";
import { authGateState } from "../../lib/authGate";

const user = { id: "u1", name: "Alice", role: "user" };

describe("authGateState", () => {
  it("waits while Convex is still checking the token", () => {
    expect(authGateState({ convexLoading: true, convexAuthenticated: false, me: undefined })).toBe("connecting");
    expect(authGateState({ convexLoading: true, convexAuthenticated: true, me: user })).toBe("connecting");
  });
  it("is rejected when Convex finished checking and didn't accept the token", () => {
    expect(authGateState({ convexLoading: false, convexAuthenticated: false, me: undefined })).toBe("rejected");
  });
  it("waits for users.me to load", () => {
    expect(authGateState({ convexLoading: false, convexAuthenticated: true, me: undefined })).toBe("connecting");
  });
  it("treats a missing user row as setting up, not ready", () => {
    expect(authGateState({ convexLoading: false, convexAuthenticated: true, me: null })).toBe("setting_up");
  });
  it("is ready once Convex accepted the token and the row exists", () => {
    expect(authGateState({ convexLoading: false, convexAuthenticated: true, me: user })).toBe("ready");
  });
});
