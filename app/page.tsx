import { SignInButton, Show } from "@clerk/nextjs";
import { fetchQuery } from "convex/nextjs";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { api } from "@/convex/_generated/api";
import { PublicToolsView } from "@/features/tools/views/PublicToolsView";

/**
 * Public landing page. The hero is static (prerendered); the tool list and the
 * auth-dependent button are request-time and sit inside <Suspense>
 * (Cache Components).
 */
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-12 px-6 py-16 sm:py-24">
      <section className="flex flex-col items-start gap-5">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">LendLoop</p>
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
          Borrow what you need. Lend what you don&apos;t.
        </h1>
        <p className="max-w-xl text-lg text-muted">
          A neighborhood board for drills, ladders, tents and pasta makers. Ask a neighbor instead of buying one more
          thing you&apos;ll use twice.
        </p>
        <Suspense fallback={<div className="h-10" />}>
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button className="inline-flex min-h-11 items-center rounded-md bg-accent px-5 text-sm font-medium text-accent-fg hover:bg-accent-hover">
                Sign in to lend or borrow
              </button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            <Link
              href="/tools"
              className="inline-flex min-h-11 items-center rounded-md bg-accent px-5 text-sm font-medium text-accent-fg hover:bg-accent-hover"
            >
              Go to the board
            </Link>
          </Show>
        </Suspense>
      </section>

      <section aria-labelledby="available-heading" className="flex flex-col gap-4">
        <h2 id="available-heading" className="text-xl font-semibold">
          Available now
        </h2>
        <Suspense fallback={<p className="text-sm text-muted">Loading tools…</p>}>
          <PublicToolList />
        </Suspense>
      </section>
    </main>
  );
}

/** Request-time: reads the current day, then fetches the anonymous-safe list. */
async function PublicToolList() {
  await connection();
  const today = new Date().toISOString().slice(0, 10); // fixed UTC day, like the rest of LendLoop
  const tools = await fetchQuery(api.presentation.tools.listPublic, { today });
  return <PublicToolsView tools={tools} />;
}
