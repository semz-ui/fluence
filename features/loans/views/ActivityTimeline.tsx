import type { LoanActivityVM } from "../viewmodels/useLoanActivityVM";

/**
 * "Activity" disclosure on a loan: a native <details>, so it's keyboard- and
 * screen-reader-friendly with no script, and the data loads only when opened.
 */
export function ActivityTimeline({ vm, toolName }: { vm: LoanActivityVM; toolName: string }) {
  return (
    <details className="group mt-1 text-sm" onToggle={(e) => vm.setOpen(e.currentTarget.open)}>
      <summary className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded text-accent underline-offset-2 hover:underline">
        <span aria-hidden className="inline-block transition-transform group-open:rotate-90">›</span>
        Activity<span className="sr-only"> for {toolName}</span>
      </summary>
      {vm.state === "loading" && <p className="mt-2 text-muted">Loading activity…</p>}
      {vm.state === "ready" && (
        <ol className="mt-2 flex flex-col gap-1.5 border-l-2 border-line pl-3">
          {vm.items.map((item) => (
            <li key={item.key} className="flex flex-wrap items-baseline gap-x-2">
              <span className={item.tone === "warning" ? "font-medium text-danger" : undefined}>
                {item.tone === "warning" && <span aria-hidden>⚠ </span>}
                {item.text}
              </span>
              <time dateTime={item.iso} title={item.iso.replace("T", " ").slice(0, 16) + " UTC"} className="text-xs text-muted">
                {item.when}
              </time>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
