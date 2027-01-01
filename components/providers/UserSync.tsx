"use client";

import { useConvexAuth, useMutation } from "convex/react";
import { useEffect, useRef } from "react";
import { api } from "@/convex/_generated/api";

/**
 * Creates/refreshes the signed-in user's Convex row once per session.
 * Uses Convex's own auth state (useConvexAuth), which only turns true after
 * Convex has validated the Clerk token, so `store` never runs too early.
 *
 * Production alternative: Clerk user webhooks (see PLAN.md production notes).
 */
export function UserSync() {
  const { isAuthenticated } = useConvexAuth();
  const store = useMutation(api.presentation.users.store);
  const synced = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) {
      synced.current = false;
      return;
    }
    if (synced.current) return;
    synced.current = true;
    store({}).catch(() => {
      synced.current = false; // retry on the next auth change
    });
  }, [isAuthenticated, store]);

  return null;
}
