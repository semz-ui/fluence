import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { UndoToasts } from "@/components/ui/Toast";
import type { IncomingRequestsVM } from "../viewmodels/useIncomingRequestsVM";
import type { LoanRowVM } from "../model/loanRow";
import { LoanListSkeleton, LoanSection } from "./LoanRow";

export function IncomingRequestsView({ vm, renderActivity }: { vm: IncomingRequestsVM; renderActivity?: (row: LoanRowVM) => ReactNode }) {
  const visible = (rows: typeof vm.sections.pending) => rows.filter((r) => !vm.isHidden(r.id));

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold tracking-tight">Incoming requests</h1>

      {vm.error && (
        <p role="alert" className="rounded-md border border-danger px-3 py-2 text-sm text-danger">
          {vm.error}
        </p>
      )}

      {vm.state === "loading" && <LoanListSkeleton />}

      {vm.state === "empty" && (
        <EmptyState
          title="No requests yet"
          action={
            <Link href="/listings" className="text-sm font-medium text-accent underline">
              Go to My listings
            </Link>
          }
        >
          When a neighbor asks to borrow one of your tools, it shows up here.
        </EmptyState>
      )}

      {vm.state === "ready" && (
        <>
          <LoanSection
            renderActivity={renderActivity}
            title="Needs your answer"
            rows={visible(vm.sections.pending)}
            empty="You're all caught up."
            renderActions={(row) => (
              <>
                <Button
                  onClick={() => vm.approve(row)}
                  busy={vm.busyId === row.id}
                  busyLabel="Approving…"
                  aria-label={`Approve ${row.toolName} for ${row.person.replace("Asked by ", "")}`}
                >
                  Approve
                </Button>
                <Button variant="secondary" onClick={() => vm.decline(row)} disabled={vm.busyId === row.id} aria-label={`Decline ${row.toolName} request`}>
                  Decline
                </Button>
              </>
            )}
          />
          <LoanSection
            renderActivity={renderActivity}
            title="Lent out"
            rows={visible(vm.sections.approved)}
            renderActions={(row) => (
              <Button variant="secondary" onClick={() => vm.markReturned(row)} aria-label={`Mark ${row.toolName} returned`}>
                Mark returned
              </Button>
            )}
          />
          <LoanSection renderActivity={renderActivity} title="History" rows={vm.sections.history} />
        </>
      )}

      <UndoToasts items={vm.toasts} onUndo={vm.undo} />
    </div>
  );
}
