import { CATEGORY_LABELS, type Category } from "../model/labels";

export interface PublicToolItem {
  name: string;
  category: Category;
}

/** Landing page list: tool names grouped by category. No owner details (PLAN.md §4.1). */
export function PublicToolsView({ tools }: { tools: PublicToolItem[] }) {
  if (tools.length === 0) {
    return <p className="text-sm text-muted">No tools are available right now. Check back soon, or sign in and list one.</p>;
  }

  const groups = new Map<Category, string[]>();
  for (const t of tools) groups.set(t.category, [...(groups.get(t.category) ?? []), t.name]);

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {[...groups.entries()].map(([category, names]) => (
        <section key={category} aria-labelledby={`cat-${category}`}>
          <h3 id={`cat-${category}`} className="text-sm font-semibold uppercase tracking-wide text-muted">
            {CATEGORY_LABELS[category]} <span className="font-normal">({names.length})</span>
          </h3>
          <ul className="mt-2 flex flex-col gap-1">
            {names.map((name, i) => (
              <li key={`${name}-${i}`} className="text-base">
                {name}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
