import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import type { ToolsVM } from "../viewmodels/useToolsVM";
import { CategoryFilter } from "./CategoryFilter";
import { ToolCard } from "./ToolCard";
import { ToolGridSkeleton } from "./ToolGridSkeleton";

/** `requestSlot` is the request form, rendered by the screen (it has its own ViewModel). */
export function ToolsView({ vm, requestSlot }: { vm: ToolsVM; requestSlot: ReactNode }) {
  return (
    <section className="flex flex-col gap-6" aria-labelledby="tools-heading">
      <div className="flex flex-col gap-4">
        <h1 id="tools-heading" className="text-2xl font-semibold tracking-tight">
          {vm.heading}
        </h1>
        <CategoryFilter filters={vm.filters} />
      </div>

      <p className="text-sm text-accent empty:hidden">
        {vm.notice}
      </p>

      {vm.state === "loading" && <ToolGridSkeleton />}

      {vm.state === "empty" &&
        (vm.isFiltered ? (
          <EmptyState
            title="Nothing in this category yet"
            action={
              <Link href={vm.clearFilterHref} className="text-sm font-medium text-accent underline">
                Show all tools
              </Link>
            }
          >
            Try another category, or list one of your own tools so neighbors can borrow it.
          </EmptyState>
        ) : (
          <EmptyState
            title="No tools listed yet"
            action={
              <Link href="/listings" className="text-sm font-medium text-accent underline">
                List your first tool
              </Link>
            }
          >
            Be the first: list a tool you rarely use and help a neighbor out.
          </EmptyState>
        ))}

      {vm.state === "ready" && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {vm.cards.map((card) => (
            <li key={card.id}>
              <ToolCard
                card={card}
                actions={
                  card.isMine ? undefined : (
                    <Button variant="secondary" onClick={() => vm.openRequest(card.id)} aria-label={`Ask to borrow ${card.name}`}>
                      Ask to borrow
                    </Button>
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={vm.request !== null}
        onClose={() => vm.request?.close()}
        title={`Borrow "${vm.request?.toolName ?? ""}"`}
        description="The owner gets your request and decides. Nothing is booked until they approve."
      >
        {requestSlot}
      </Dialog>
    </section>
  );
}
