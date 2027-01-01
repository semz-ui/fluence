/**
 * Undo toasts, stacked bottom-left. The Undo button is a real button reachable
 * by keyboard; toasts don't steal focus. They are announced through the app's
 * single live region (lib/announce.tsx), not here.
 */
export interface ToastItem {
  key: string;
  label: string;
}

export function UndoToasts({ items, onUndo }: { items: ToastItem[]; onUndo: (key: string) => void }) {
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-50 flex flex-col gap-2">
      {items.map((item) => (
        <div
          key={item.key}
          className="pointer-events-auto flex min-w-72 items-center justify-between gap-4 rounded-lg bg-stone-900 px-4 py-3 text-sm text-white shadow-lg dark:bg-stone-100 dark:text-stone-900"
        >
          <span>{item.label}</span>
          <button
            type="button"
            onClick={() => onUndo(item.key)}
            aria-label={`Undo: ${item.label}`}
            className="min-h-9 rounded px-2 font-semibold underline underline-offset-2"
          >
            Undo
          </button>
        </div>
      ))}
    </div>
  );
}
