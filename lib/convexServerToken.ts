/**
 * Gets the Clerk token Convex accepts, on the server, the same way
 * `ConvexProviderWithClerk` does in the browser:
 *
 * - Clerk's native Convex integration puts `aud: "convex"` on the normal
 *   session token, so no JWT template exists and plain `getToken()` is right.
 * - Older setups use a JWT template named "convex" instead.
 *
 * Any Clerk error (e.g. the template is missing) yields `undefined` instead of
 * crashing the page; Convex then treats the caller as signed out.
 */

export type ConvexTokenRequest = { template?: "convex" };

export function convexTokenRequest(sessionClaims: object | null | undefined): ConvexTokenRequest {
  const aud = (sessionClaims as { aud?: unknown } | null | undefined)?.aud;
  const hasConvexAudience = aud === "convex" || (Array.isArray(aud) && aud.includes("convex"));
  return hasConvexAudience ? {} : { template: "convex" };
}

export interface ClerkServerAuth {
  sessionClaims: object | null | undefined;
  getToken: (options?: ConvexTokenRequest) => Promise<string | null>;
}

export async function getConvexServerToken(auth: ClerkServerAuth): Promise<string | undefined> {
  try {
    return (await auth.getToken(convexTokenRequest(auth.sessionClaims))) ?? undefined;
  } catch {
    return undefined;
  }
}
