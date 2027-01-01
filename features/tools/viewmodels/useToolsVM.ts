"use client";

import { useQuery } from "convex/react";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useToday } from "@/lib/today";
import { CATEGORY_LABELS, CATEGORY_OPTIONS, isCategory } from "../model/labels";
import { toToolCardVM, type ToolCardVM } from "../model/toolCard";
import { useNotice } from "@/lib/announce";

export interface CategoryFilterVM {
  label: string;
  href: string;
  selected: boolean;
}

export interface ToolsVM {
  state: "loading" | "empty" | "ready";
  heading: string;
  filters: CategoryFilterVM[];
  cards: ToolCardVM[];
  isFiltered: boolean;
  clearFilterHref: string;
  /** Polite confirmation after sending a request. */
  notice: string | null;
  openRequest: (toolId: string) => void;
  request: null | { toolId: Id<"tools">; toolName: string; close: () => void; onSent: (message: string) => void };
}

/**
 * "All tools" screen. The category filter lives in the URL (?category=garden),
 * so it survives reloads, can be shared, and works with the back button.
 */
export function useToolsVM(): ToolsVM {
  const pathname = usePathname();
  const params = useSearchParams();
  const today = useToday();

  const raw = params.get("category");
  const category = isCategory(raw) ? raw : undefined;
  const tools = useQuery(api.presentation.tools.listAll, { today, category });
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [notice, setNotice] = useNotice();
  const requesting = tools?.find((t) => t.id === requestingId) ?? null;

  const filters: CategoryFilterVM[] = [
    { label: "All", href: pathname, selected: category === undefined },
    ...CATEGORY_OPTIONS.map((o) => ({
      label: o.label,
      href: `${pathname}?category=${o.value}`,
      selected: o.value === category,
    })),
  ];

  return {
    state: tools === undefined ? "loading" : tools.length === 0 ? "empty" : "ready",
    heading: category ? CATEGORY_LABELS[category] : "All tools",
    filters,
    cards: (tools ?? []).map(toToolCardVM),
    isFiltered: category !== undefined,
    clearFilterHref: pathname,
    notice,
    openRequest: (toolId) => {
      setNotice(null);
      setRequestingId(toolId);
    },
    request: requesting && {
      toolId: requesting.id,
      toolName: requesting.name,
      close: () => setRequestingId(null),
      onSent: (message) => {
        setRequestingId(null);
        setNotice(message);
      },
    },
  };
}
