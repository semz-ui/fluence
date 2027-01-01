"use client";

import { UserButton } from "@clerk/nextjs";
import { useConvexAuth, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { AnnouncerProvider } from "@/lib/announce";
import { ConvexAuthGate } from "./providers/ConvexAuthGate";

/** Navigation for the signed-in app. Items are added as their screens ship. */
const NAV = [
  { href: "/tools", label: "Tools" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming" },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isAuthenticated } = useConvexAuth();
  // Live count; the query needs the synced user, so it waits for Convex auth.
  const waiting = useQuery(api.presentation.loans.incomingPendingCount, isAuthenticated ? {} : "skip");
  const me = useQuery(api.presentation.users.me, isAuthenticated ? {} : "skip");
  // UX only: the link is hidden for non-admins; the page and Convex enforce access.
  const nav = me?.role === "admin" ? [...NAV, { href: "/admin", label: "Admin" }] : NAV;

  return (
    <AnnouncerProvider>
      <div className="flex min-h-full flex-1 flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
          Skip to content
        </a>
        <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-4 sm:px-6">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              LendLoop
            </Link>
            <nav aria-label="Main" className="flex-1 overflow-x-auto">
              <ul className="flex gap-1">
                {nav.map((item) => {
                  const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={current ? "page" : undefined}
                        className={`inline-flex min-h-10 items-center whitespace-nowrap rounded-md px-3 text-sm ${
                          current ? "bg-bg font-semibold" : "text-muted hover:text-fg"
                        }`}
                      >
                        {item.label}
                        {item.href === "/incoming" && waiting ? (
                          <span className="ml-1.5 rounded-full bg-accent px-1.5 text-xs font-semibold text-accent-fg">
                            {waiting}
                            <span className="sr-only"> waiting for your answer</span>
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <UserButton />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
          <ConvexAuthGate>{children}</ConvexAuthGate>
        </main>
      </div>
    </AnnouncerProvider>
  );
}
