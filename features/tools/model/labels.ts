import { CATEGORIES, CONDITIONS, type Category, type Condition } from "@/convex/domain/tool";
import { CATEGORY_LABELS } from "@/lib/labels";

export { CATEGORY_LABELS };

export type { Category, Condition };

export const CONDITION_LABELS: Record<Condition, string> = {
  new: "New",
  good: "Good",
  fair: "Fair",
  worn: "Worn but works",
};

export const CATEGORY_OPTIONS = CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] }));
export const CONDITION_OPTIONS = CONDITIONS.map((value) => ({ value, label: CONDITION_LABELS[value] }));

export function isCategory(value: string | null | undefined): value is Category {
  return value != null && (CATEGORIES as readonly string[]).includes(value);
}

/** One line shown next to the badge, so it's clear what "trusted" means and doesn't mean. */
export const TRUSTED_LENDER_MEANING =
  "Marked by a LendLoop admin for a good lending history. It's not an identity check.";
