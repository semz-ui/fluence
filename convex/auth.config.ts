import type { AuthConfig } from "convex/server";

/**
 * Convex verifies Clerk-issued JWTs against this issuer.
 * Set it with: npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-instance>.clerk.accounts.dev
 * `applicationID` must match the token's `aud` claim ("convex"), which Clerk's Convex integration sets.
 */
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
