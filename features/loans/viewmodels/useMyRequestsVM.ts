"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useDeferredActions } from "@/lib/useDeferredActions";
import { useToday } from "@/lib/today";
import { toUserError } from "@/lib/userError";
import { toSections, type LoanRowVM, type LoanSectionsVM } from "../model/loanRow";

export interface MyRequestsVM {
  state: "loading" | "empty" | "ready";
  sections: LoanSectionsVM;
  /** Rows waiting out their undo window are hidden from their section. */
  isHidden: (loanId: string) => boolean;
  error: string | null;
  cancel: (row: LoanRowVM) => void;
  toasts: Array<{ key: string; label: string }>;
  undo: (key: string) => void;
}

const EMPTY: LoanSectionsVM = { pending: [], approved: [], history: [] };

/** Borrower side. Cancelling is easy to tap by mistake, so it gets an undo window. */
export function useMyRequestsVM(): MyRequestsVM {
  const today = useToday();
  const groups = useQuery(api.presentation.loans.listMine, { today });
  const cancelLoan = useMutation(api.presentation.loans.cancel);
  const [error, setError] = useState<string | null>(null);
  const deferred = useDeferredActions((e) => setError(toUserError(e).message));

  const sections = groups ? toSections(groups, "borrower", today) : EMPTY;
  const total = sections.pending.length + sections.approved.length + sections.history.length;

  return {
    state: groups === undefined ? "loading" : total === 0 ? "empty" : "ready",
    sections,
    isHidden: deferred.isPending,
    error,
    cancel: (row) => {
      setError(null);
      deferred.schedule(row.id, `Cancelled your request for the ${row.toolName}`, async () => {
        await cancelLoan({ loanId: row.id as Id<"loans"> });
      });
    },
    toasts: deferred.pending,
    undo: deferred.undo,
  };
}
