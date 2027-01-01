"use client";

import type { Id } from "@/convex/_generated/dataModel";
import { useRequestLoanVM } from "./viewmodels/useRequestLoanVM";
import { useToolsVM } from "./viewmodels/useToolsVM";
import { RequestLoanFormView } from "./views/RequestLoanFormView";
import { ToolsView } from "./views/ToolsView";

/** Screen = ViewModel → View. The only place the two meet. */
export function ToolsScreen() {
  const vm = useToolsVM();
  const request = vm.request;
  const requestSlot = request && (
    // Keyed so each tool gets a fresh form.
    <RequestLoanForm key={request.toolId} toolId={request.toolId} toolName={request.toolName} onSent={request.onSent} onCancel={request.close} />
  );
  return <ToolsView vm={vm} requestSlot={requestSlot} />;
}

function RequestLoanForm(props: { toolId: Id<"tools">; toolName: string; onSent: (m: string) => void; onCancel: () => void }) {
  const vm = useRequestLoanVM(props);
  return <RequestLoanFormView vm={vm} onCancel={props.onCancel} />;
}
