"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * One polite live region for the whole signed-in app. Screens call
 * `announce(...)` (or set a notice with `useNotice`) instead of each owning an
 * aria-live element, so screen readers get one predictable source of status
 * messages and nothing is announced twice. Errors still use role="alert".
 */
const AnnounceContext = createContext<(message: string) => void>(() => {});

export function AnnouncerProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const announce = useCallback((next: string) => {
    // Clear first so the same text twice in a row is still announced.
    setMessage("");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(next), 50);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <AnnounceContext.Provider value={announce}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {message}
      </div>
    </AnnounceContext.Provider>
  );
}

export function useAnnounce(): (message: string) => void {
  return useContext(AnnounceContext);
}

/** A visible success message that is also announced once when set. */
export function useNotice(): [string | null, (message: string | null) => void] {
  const [notice, setNotice] = useState<string | null>(null);
  const announce = useAnnounce();
  const set = useCallback(
    (message: string | null) => {
      setNotice(message);
      if (message) announce(message);
    },
    [announce],
  );
  return [notice, set];
}
