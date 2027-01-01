import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

/**
 * Labelled form controls with hint and error text wired up for assistive tech
 * (aria-invalid + aria-describedby). Error messages follow GOV.UK style: say
 * what's wrong and how to fix it; fields are never cleared on error.
 */
interface FieldShellProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: (describedBy: string | undefined, invalid: boolean) => ReactNode;
}

function FieldShell({ id, label, hint, error, children }: FieldShellProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {children(describedBy, Boolean(error))}
    </div>
  );
}

const control =
  "min-h-10 w-full rounded-md border bg-surface px-3 py-2 text-sm text-fg aria-[invalid=true]:border-danger border-line";

type Common = { id: string; label: string; hint?: string; error?: string };

export function TextField({ id, label, hint, error, ...rest }: Common & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      {(describedBy, invalid) => (
        <input id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={control} {...rest} />
      )}
    </FieldShell>
  );
}

export function TextArea({ id, label, hint, error, ...rest }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      {(describedBy, invalid) => (
        <textarea id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={control} rows={3} {...rest} />
      )}
    </FieldShell>
  );
}

export function Select({
  id,
  label,
  hint,
  error,
  options,
  ...rest
}: Common & SelectHTMLAttributes<HTMLSelectElement> & { options: ReadonlyArray<{ value: string; label: string }> }) {
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      {(describedBy, invalid) => (
        <select id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={control} {...rest}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </FieldShell>
  );
}
