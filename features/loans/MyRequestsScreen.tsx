"use client";

import { LoanActivity } from "./LoanActivity";
import { useMyRequestsVM } from "./viewmodels/useMyRequestsVM";
import { MyRequestsView } from "./views/MyRequestsView";

export function MyRequestsScreen() {
  return (
    <MyRequestsView
      vm={useMyRequestsVM()}
      renderActivity={(row) => <LoanActivity loanId={row.id} toolName={row.toolName} side="borrower" />}
    />
  );
}
