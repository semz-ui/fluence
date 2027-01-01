"use client";

import { useConvexAuth, useQuery } from "convex/react";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { authGateState } from "@/lib/authGate";

/**
 * Renders the signed-in screens only once Convex has accepted the Clerk token
 * and the user's row exists, so no authed query runs too early.
 */
export function ConvexAuthGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.presentation.users.me, isAuthenticated ? {} : "skip");
  const state = authGateState({ convexLoading: isLoading, convexAuthenticated: isAuthenticated, me });

  if (state === "ready") return <>{children}</>;

  if (state === "rejected") {
    return (
      <div role="alert" className="mx-auto flex max-w-md flex-col gap-2 py-16 text-center">
        <h1 className="text-lg font-semibold">We couldn&apos;t connect your sign-in</h1>
        <p className="text-sm text-muted">
          You&apos;re signed in, but the database didn&apos;t accept the session. Try reloading the page. If you run
          this app, check <code>CLERK_JWT_ISSUER_DOMAIN</code> on the Convex deployment and that Clerk&apos;s Convex
          integration is active (README → Troubleshooting).
        </p>
      </div>
    );
  }

  return (
    <p role="status" className="py-16 text-center text-sm text-muted">
      {state === "setting_up" ? "Setting up your account…" : "Signing you in…"}
    </p>
  );
}
