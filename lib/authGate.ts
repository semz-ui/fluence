/**
 * Can the signed-in screens run their Convex queries yet?
 *
 * Clerk (server-side) has already let the user in, but Convex must validate
 * the Clerk token AND the user's row must exist (UserSync creates it on first
 * sign-in). Authed queries that run before both are true fail with
 * UNAUTHENTICATED or USER_NOT_SYNCED, so screens wait for "ready".
 */
export type AuthGateState = "connecting" | "setting_up" | "rejected" | "ready";

export function authGateState(input: {
  convexLoading: boolean;
  convexAuthenticated: boolean;
  /** users.me: undefined while loading or skipped, null when the row doesn't exist yet. */
  me: unknown;
}): AuthGateState {
  if (input.convexLoading) return "connecting";
  // Convex finished checking and didn't accept the token: wrong issuer or no Convex integration in Clerk.
  if (!input.convexAuthenticated) return "rejected";
  if (input.me === undefined) return "connecting";
  if (input.me === null) return "setting_up";
  return "ready";
}
