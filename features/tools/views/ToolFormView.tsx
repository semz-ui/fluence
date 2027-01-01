import { Button } from "@/components/ui/Button";
import { Select, TextArea, TextField } from "@/components/ui/Field";
import type { Category, Condition } from "../model/labels";
import type { ToolFormVM } from "../viewmodels/useToolFormVM";

export function ToolFormView({ vm, onCancel }: { vm: ToolFormVM; onCancel: () => void }) {
  return (
    <form onSubmit={vm.submit} noValidate className="flex flex-col gap-4">
      {vm.formError && (
        <p role="alert" className="rounded-md border border-danger px-3 py-2 text-sm text-danger">
          {vm.formError}
        </p>
      )}

      <TextField
        id="tool-name"
        label="Name"
        hint="What neighbors would search for, e.g. Cordless drill"
        value={vm.values.name}
        maxLength={vm.limits.name}
        onChange={(e) => vm.setField("name", e.target.value)}
        error={vm.errors.name}
        autoFocus
        required
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          id="tool-category"
          label="Category"
          value={vm.values.category}
          options={vm.categoryOptions}
          onChange={(e) => vm.setField("category", e.target.value as Category)}
          error={vm.errors.category}
        />
        <Select
          id="tool-condition"
          label="Condition"
          value={vm.values.condition}
          options={vm.conditionOptions}
          onChange={(e) => vm.setField("condition", e.target.value as Condition)}
          error={vm.errors.condition}
        />
      </div>

      <TextArea
        id="tool-description"
        label="Short description (optional)"
        hint={`Anything a borrower should know. Up to ${vm.limits.description} characters.`}
        value={vm.values.description}
        maxLength={vm.limits.description}
        onChange={(e) => vm.setField("description", e.target.value)}
        error={vm.errors.description}
      />

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" busy={vm.submitting} busyLabel="Saving…">
          {vm.submitLabel}
        </Button>
      </div>
    </form>
  );
}
