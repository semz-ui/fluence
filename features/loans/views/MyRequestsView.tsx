import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { UndoToasts } from "@/components/ui/Toast";
import type { MyRequestsVM } from "../viewmodels/useMyRequestsVM";
import type { LoanRowVM } from "../model/loanRow";
import { LoanListSkeleton, LoanSection } from "./LoanRow";

export function MyRequestsView({ vm, renderActivity }: { vm: MyRequestsVM; renderActivity?: (row: LoanRowVM) => ReactNode }) {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">My requests</h1>

      {vm.error && (
        <p role="alert" className="rounded-md border border-danger px-3 py-2 text-sm text-danger">
          {vm.error}
        </p>
      )}

      {vm.state === "loading" && <LoanListSkeleton />}

      {vm.state === "empty" && (
        <EmptyState
          title="You haven't asked to borrow anything yet"
          action={
            <Link href="/tools" className="text-sm font-medium text-accent underline">
              Browse tools
            </Link>
          }
        >
          Find something on the board and pick the days you need it.
        </EmptyState>
      )}

      {vm.state === "ready" && (
        <>
          <LoanSection renderActivity={renderActivity} title="Borrowing now" rows={vm.sections.approved} />
          <LoanSection
            renderActivity={renderActivity}
            title="Waiting for an answer"
            rows={vm.sections.pending.filter((r) => !vm.isHidden(r.id))}
            renderActions={(row) => (
              <Button variant="ghost" onClick={() => vm.cancel(row)} aria-label={`Cancel request for ${row.toolName}`}>
                Cancel request
              </Button>
            )}
          />
          <LoanSection renderActivity={renderActivity} title="Past requests" rows={vm.sections.history} />
        </>
      )}

      <UndoToasts items={vm.toasts} onUndo={vm.undo} />
    </div>
  );
}
