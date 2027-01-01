import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * Next.js 16 `proxy` (formerly `middleware`). It only makes Clerk's auth state
 * available to the app; it does NOT protect routes.
 *
 * Route matching here is deprecated in Clerk 7 (`createRouteMatcher`, since
 * 7.5.14): Server Functions are addressed by ID, not path, so a path matcher can
 * miss them. Instead, every protected resource guards itself with
 * `await auth.protect()` (see app/(app)/layout.tsx and each page), and
 * `@clerk/next/require-auth-protection` in eslint.config.mjs flags any that don't.
 *
 * Data is protected in Convex functions regardless (PLAN.md §2.1).
 */
export default clerkMiddleware();

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
