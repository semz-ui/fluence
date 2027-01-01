"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useDeferredActions } from "@/lib/useDeferredActions";
import { useToday } from "@/lib/today";
import { toUserError } from "@/lib/userError";
import { toSections, type LoanRowVM, type LoanSectionsVM } from "../model/loanRow";

export interface IncomingRequestsVM {
  state: "loading" | "empty" | "ready";
  sections: LoanSectionsVM;
  /** Row with an approve request in flight. */
  busyId: string | null;
  /** Rows waiting out their undo window are hidden from their section. */
  isHidden: (loanId: string) => boolean;
  error: string | null;
  approve: (row: LoanRowVM) => Promise<void>;
  decline: (row: LoanRowVM) => void;
  markReturned: (row: LoanRowVM) => void;
  toasts: Array<{ key: string; label: string }>;
  undo: (key: string) => void;
}

const EMPTY: LoanSectionsVM = { pending: [], approved: [], history: [] };

/**
 * Lender side. Approve runs at once (it's what the borrower is waiting for and
 * it can be followed by "mark returned"). Decline and mark returned are easy to
 * hit by mistake, so they get an undo window instead of a confirm dialog.
 */
export function useIncomingRequestsVM(): IncomingRequestsVM {
  const today = useToday();
  const groups = useQuery(api.presentation.loans.listIncomingRequests, { today });
  const decide = useMutation(api.presentation.loans.decide);
  const returned = useMutation(api.presentation.loans.markAsReturned);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const deferred = useDeferredActions((e) => setError(toUserError(e).message));

  const sections = groups ? toSections(groups, "lender", today) : EMPTY;
  const total = sections.pending.length + sections.approved.length + sections.history.length;

  return {
    state: groups === undefined ? "loading" : total === 0 ? "empty" : "ready",
    sections,
    busyId,
    isHidden: deferred.isPending,
    error,

    approve: async (row) => {
      setBusyId(row.id);
      setError(null);
      try {
        await decide({ loanId: row.id as Id<"loans">, decision: "approved" });
      } catch (e) {
        setError(toUserError(e).message);
      } finally {
        setBusyId(null);
      }
    },
    decline: (row) => {
      setError(null);
      deferred.schedule(row.id, `Declined ${row.toolName} request`, async () => {
        await decide({ loanId: row.id as Id<"loans">, decision: "declined" });
      });
    },
    markReturned: (row) => {
      setError(null);
      deferred.schedule(row.id, `${row.toolName} marked returned`, async () => {
        await returned({ loanId: row.id as Id<"loans"> });
      });
    },

    toasts: deferred.pending,
    undo: deferred.undo,
  };
}
