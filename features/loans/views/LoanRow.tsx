import type { ReactNode } from "react";
import { Tag } from "@/components/ui/Tag";
import type { LoanRowVM } from "../model/loanRow";

/** One loan. Overdue rows get a red edge *and* a text label (never color alone). */
export function LoanRow({ row, actions, activity }: { row: LoanRowVM; actions?: ReactNode; activity?: ReactNode }) {
  return (
    <li
      className={`flex flex-col gap-3 rounded-lg border bg-surface p-4 sm:flex-row sm:items-start sm:justify-between ${
        row.overdue ? "border-l-4 border-danger" : "border-line"
      }`}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{row.toolName}</h3>
          <Tag tone={row.status.tone}>{row.status.label}</Tag>
          {row.toolNote && <span className="text-xs text-muted">{row.toolNote}</span>}
        </div>
        <p className="text-sm">
          {row.dates}
          {row.due && (
            <>
              {" · "}
              <span className={row.overdue ? "font-semibold text-danger" : "text-muted"}>{row.due}</span>
            </>
          )}
        </p>
        <p className="text-sm text-muted">
          {row.person}
          {row.contact && (
            <>
              {" · "}
              <a href={`mailto:${row.contact}`} className="text-accent underline">
                {row.contact}
              </a>
            </>
          )}
        </p>
        {row.message && <p className="mt-1 border-l-2 border-line pl-3 text-sm italic">“{row.message}”</p>}
        {activity}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </li>
  );
}

export function LoanSection({
  title,
  rows,
  renderActions,
  renderActivity,
  empty,
}: {
  title: string;
  rows: LoanRowVM[];
  renderActions?: (row: LoanRowVM) => ReactNode;
  /** The row's activity timeline (a slot, so this View stays free of data fetching). */
  renderActivity?: (row: LoanRowVM) => ReactNode;
  empty?: string;
}) {
  if (rows.length === 0 && !empty) return null;
  const id = `section-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {title} <span className="font-normal text-muted">({rows.length})</span>
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <LoanRow key={row.id} row={row} actions={renderActions?.(row)} activity={renderActivity?.(row)} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function LoanListSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <ul aria-hidden className="flex flex-col gap-3">
        {Array.from({ length: 3 }, (_, i) => (
          <li key={i} className="h-24 animate-pulse rounded-lg border border-line bg-surface" />
        ))}
      </ul>
    </div>
  );
}
