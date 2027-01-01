/** Placeholder cards while a full list loads. Hidden from assistive tech; the page announces "Loading". */
export function ToolGridSkeleton() {
  return (
    <div role="status" aria-label="Loading tools">
      <ul aria-hidden className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="h-36 animate-pulse rounded-lg border border-line bg-surface" />
        ))}
      </ul>
    </div>
  );
}
