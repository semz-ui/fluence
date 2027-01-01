"use client";

import type { Side } from "./model/loanRow";
import { useLoanActivityVM } from "./viewmodels/useLoanActivityVM";
import { ActivityTimeline } from "./views/ActivityTimeline";

/** ViewModel → View for one loan's timeline; Screens pass it to rows as a slot. */
export function LoanActivity({ loanId, toolName, side }: { loanId: string; toolName: string; side: Side }) {
  return <ActivityTimeline vm={useLoanActivityVM(loanId, side)} toolName={toolName} />;
}
