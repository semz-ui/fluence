"use client";

import type { Id } from "@/convex/_generated/dataModel";
import { useMyListingsVM } from "./viewmodels/useMyListingsVM";
import { useToolFormVM, type ToolFormValues } from "./viewmodels/useToolFormVM";
import { MyListingsView } from "./views/MyListingsView";
import { ToolFormView } from "./views/ToolFormView";

export function MyListingsScreen() {
  const vm = useMyListingsVM();
  const form = vm.form;

  const formSlot =
    form === null ? null : form.initial === undefined ? (
      <p role="status" className="text-sm text-muted">
        Loading listing…
      </p>
    ) : (
      // Keyed so the form's state resets between "create" and each edited tool.
      <ToolForm key={form.toolId ?? "new"} initial={form.initial} toolId={form.toolId} onSaved={form.onSaved} onCancel={form.close} />
    );

  return <MyListingsView vm={vm} formSlot={formSlot} />;
}

function ToolForm(props: {
  initial: ToolFormValues;
  toolId?: Id<"tools">;
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const vm = useToolFormVM(props);
  return <ToolFormView vm={vm} onCancel={props.onCancel} />;
}
