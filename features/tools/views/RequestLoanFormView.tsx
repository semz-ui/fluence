import { Button } from "@/components/ui/Button";
import { TextArea, TextField } from "@/components/ui/Field";
import type { RequestLoanVM } from "../viewmodels/useRequestLoanVM";

export function RequestLoanFormView({ vm, onCancel }: { vm: RequestLoanVM; onCancel: () => void }) {
  return (
    <form onSubmit={vm.submit} noValidate className="flex flex-col gap-4">
      {vm.formError && (
        <p role="alert" className="rounded-md border border-danger px-3 py-2 text-sm text-danger">
          {vm.formError}
        </p>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">When do you need it?</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="loan-start"
            label="From"
            type="date"
            value={vm.startDate}
            min={vm.minStart}
            onChange={(e) => vm.setStart(e.target.value)}
            error={vm.errors.startDate}
            required
          />
          <TextField
            id="loan-end"
            label="Until (return day)"
            type="date"
            value={vm.endDate}
            min={vm.startDate || vm.minStart}
            max={vm.maxEnd}
            onChange={(e) => vm.setEnd(e.target.value)}
            error={vm.errors.endDate}
            required
          />
        </div>
        <p className="text-xs text-muted">
          {vm.lengthLabel ? `${vm.lengthLabel}, both days included. Up to 30 days.` : "Up to 30 days, both days included."}
        </p>
      </fieldset>

      {vm.booked && vm.booked.length > 0 && (
        <div className="rounded-md bg-bg px-3 py-2 text-sm">
          <p className="font-medium">Already booked</p>
          <ul className="mt-1 list-disc pl-5 text-muted">
            {vm.booked.map((range) => (
              <li key={range}>{range}</li>
            ))}
          </ul>
        </div>
      )}

      <TextArea
        id="loan-message"
        label="Message to the owner (optional)"
        hint="What it's for, or when you could pick it up."
        value={vm.message}
        maxLength={vm.messageMax}
        onChange={(e) => vm.setMessage(e.target.value)}
        error={vm.errors.message}
      />

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" busy={vm.submitting} busyLabel="Sending…">
          Send request
        </Button>
      </div>
    </form>
  );
}
