export type TagTone = "neutral" | "green" | "blue" | "amber" | "red";

const TONES: Record<TagTone, string> = {
  neutral: "bg-stone-100 text-stone-800 dark:bg-stone-800 dark:text-stone-100",
  green: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
  blue: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  amber: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  red: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
};

/**
 * Status tag (GOV.UK style): light background, dark text, sentence-case label.
 * Color is never the only signal (WCAG 1.4.1): the text always says the status.
 * Not interactive.
 */
export function Tag({ tone = "neutral", children }: { tone?: TagTone; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>
  );
}
