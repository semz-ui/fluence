"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAnnounce } from "./announce";

export const UNDO_WINDOW_MS = 6000;

interface Pending {
  key: string;
  label: string;
  run: () => Promise<void>;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Undo for actions that are easy to take by mistake (decline, mark returned).
 * The action is held on the client for a few seconds and sent only when the
 * window closes, so "Undo" never needs a compensating server write and n8n is
 * never notified about something the user took back. Leaving the page sends
 * whatever is still waiting, so nothing is silently dropped.
 */
export function useDeferredActions(onError: (error: unknown) => void) {
  const [pending, setPending] = useState<Array<Omit<Pending, "timer" | "run">>>([]);
  const actions = useRef(new Map<string, Pending>());
  const announce = useAnnounce();
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  });

  const commit = useCallback((key: string) => {
    const action = actions.current.get(key);
    if (!action) return;
    clearTimeout(action.timer);
    actions.current.delete(key);
    setPending((list) => list.filter((p) => p.key !== key));
    action.run().catch((error: unknown) => onErrorRef.current(error));
  }, []);

  const schedule = useCallback(
    (key: string, label: string, run: () => Promise<void>) => {
      if (actions.current.has(key)) return;
      const timer = setTimeout(() => commit(key), UNDO_WINDOW_MS);
      actions.current.set(key, { key, label, run, timer });
      setPending((list) => [...list, { key, label }]);
      announce(`${label}. Undo is available for ${UNDO_WINDOW_MS / 1000} seconds.`);
    },
    [commit, announce],
  );

  const undo = useCallback((key: string) => {
    const action = actions.current.get(key);
    if (!action) return;
    clearTimeout(action.timer);
    actions.current.delete(key);
    setPending((list) => list.filter((p) => p.key !== key));
  }, []);

  useEffect(() => {
    const map = actions.current;
    return () => {
      for (const key of [...map.keys()]) {
        const action = map.get(key)!;
        clearTimeout(action.timer);
        action.run().catch(() => {});
      }
      map.clear();
    };
  }, []);

  return {
    pending,
    isPending: (key: string) => pending.some((p) => p.key === key),
    schedule,
    undo,
    commitNow: commit,
  };
}
