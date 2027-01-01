"use client";

import { LoanActivity } from "./LoanActivity";
import { useIncomingRequestsVM } from "./viewmodels/useIncomingRequestsVM";
import { IncomingRequestsView } from "./views/IncomingRequestsView";

export function IncomingRequestsScreen() {
  return (
    <IncomingRequestsView
      vm={useIncomingRequestsVM()}
      renderActivity={(row) => <LoanActivity loanId={row.id} toolName={row.toolName} side="lender" />}
    />
  );
}
