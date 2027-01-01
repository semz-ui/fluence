import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import type { MyListingsVM } from "../viewmodels/useMyListingsVM";
import { ToolCard } from "./ToolCard";
import { ToolGridSkeleton } from "./ToolGridSkeleton";

/** `formSlot` is the create/edit form, rendered by the screen (it has its own ViewModel). */
export function MyListingsView({ vm, formSlot }: { vm: MyListingsVM; formSlot: ReactNode }) {
  return (
    <section className="flex flex-col gap-6" aria-labelledby="listings-heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 id="listings-heading" className="text-2xl font-semibold tracking-tight">
          My listings
        </h1>
        <Button onClick={vm.openCreate}>List a tool</Button>
      </div>

      <p className="text-sm text-accent empty:hidden">
        {vm.notice}
      </p>

      {vm.state === "loading" && <ToolGridSkeleton />}

      {vm.state === "empty" && (
        <EmptyState title="You haven't listed any tools" action={<Button onClick={vm.openCreate}>List a tool</Button>}>
          Listing takes a minute. You decide who borrows it and for how long.
        </EmptyState>
      )}

      {vm.state === "ready" && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {vm.cards.map((card) => (
            <li key={card.id}>
              <ToolCard
                card={{ ...card, isMine: false /* every card here is yours; skip the tag */ }}
                actions={
                  <>
                    <Button variant="secondary" onClick={() => vm.openEdit(card.id)} aria-label={`Edit ${card.name}`}>
                      Edit
                    </Button>
                    <Button variant="ghost" onClick={() => vm.askDelete(card.id)} aria-label={`Delete ${card.name}`}>
                      Delete
                    </Button>
                  </>
                }
              />
            </li>
          ))}
        </ul>
      )}

      <Dialog open={vm.form !== null} onClose={() => vm.form?.close()} title={vm.form?.title ?? ""}>
        {formSlot}
      </Dialog>

      <Dialog
        open={vm.confirmDelete !== null}
        onClose={() => vm.confirmDelete?.cancel()}
        title={`Delete "${vm.confirmDelete?.toolName ?? ""}"?`}
        description="It will be removed from the board. Past loans keep their history. You can't undo this."
      >
        {vm.confirmDelete && (
          <div className="flex flex-col gap-3">
            {vm.confirmDelete.error && (
              <p role="alert" className="text-sm font-medium text-danger">
                {vm.confirmDelete.error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={vm.confirmDelete.cancel} autoFocus>
                Keep listing
              </Button>
              <Button variant="danger" onClick={vm.confirmDelete.confirm} busy={vm.confirmDelete.busy} busyLabel="Deleting…">
                Delete listing
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </section>
  );
}
