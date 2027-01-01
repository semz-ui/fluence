"use client";

import { useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toActivityItems, type ActivityItemVM } from "../model/activity";
import type { Side } from "../model/loanRow";

export interface LoanActivityVM {
  state: "closed" | "loading" | "ready";
  items: ActivityItemVM[];
  setOpen: (open: boolean) => void;
}

/** Re-render every minute so "5 minutes ago" stays true while the panel is open. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

/** A loan's timeline, fetched only once its panel is opened (and live after that). */
export function useLoanActivityVM(loanId: string, side: Side): LoanActivityVM {
  const [open, setOpen] = useState(false);
  const entries = useQuery(api.presentation.loans.activity, open ? { loanId: loanId as Id<"loans"> } : "skip");
  const now = useNow(open);
  return {
    state: !open ? "closed" : entries === undefined ? "loading" : "ready",
    items: entries ? toActivityItems(entries, side, now) : [],
    setOpen,
  };
}
