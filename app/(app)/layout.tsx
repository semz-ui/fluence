import { auth } from "@clerk/nextjs/server";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";

/**
 * Signed-in area. Layouts don't re-run on every navigation, so each page in
 * this group must ALSO call `await auth.protect()` (enforced by
 * @clerk/next/require-auth-protection). Admin pages additionally check the role.
 *
 * Auth reads request data; with `cacheComponents` that must happen inside
 * <Suspense>, which the root layout provides. Pages get loading.tsx fallbacks.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  await auth.protect();
  return <AppShell>{children}</AppShell>;
}
