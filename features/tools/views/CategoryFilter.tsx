import Link from "next/link";
import type { CategoryFilterVM } from "../viewmodels/useToolsVM";

/** Filter chips as links: the URL holds the filter, and the current one is announced. */
export function CategoryFilter({ filters }: { filters: CategoryFilterVM[] }) {
  return (
    <nav aria-label="Filter by category">
      <ul className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <li key={f.label}>
            <Link
              href={f.href}
              aria-current={f.selected ? "page" : undefined}
              scroll={false}
              className={`inline-flex min-h-9 items-center rounded-full border px-3 text-sm ${
                f.selected ? "border-accent bg-accent text-accent-fg" : "border-line bg-surface hover:bg-bg"
              }`}
            >
              {f.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
