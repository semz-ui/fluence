"use client";

import { useMutation, useQuery } from "convex/react";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useToday } from "@/lib/today";
import { toUserError } from "@/lib/userError";
import { useNotice } from "@/lib/announce";
import {
  ADMIN_TABS,
  LOAN_FILTERS,
  isAdminTab,
  isLoanFilter,
  toAdminLoanRow,
  toAdminToolRow,
  toAdminUserRow,
  toDeliveryRow,
  type AdminLoanRow,
  type AdminTab,
  type AdminToolRow,
  type AdminUserRow,
  type DeliveryRow,
  type LoanFilter,
} from "../model/adminRows";

interface Link {
  id: string;
  label: string;
  href: string;
  selected: boolean;
}

export interface AdminVM {
  tab: AdminTab;
  tabs: Array<Link & { count?: number }>;
  loanFilters: Link[];
  /** undefined while the active tab loads. Inactive tabs aren't fetched. */
  loans: AdminLoanRow[] | undefined;
  tools: AdminToolRow[] | undefined;
  users: AdminUserRow[] | undefined;
  deliveries: DeliveryRow[] | undefined;
  busyId: string | null;
  notice: string | null;
  error: string | null;

  askRemove: (toolId: string) => void;
  confirmRemove: null | { toolName: string; owner: string; confirm: () => Promise<void>; cancel: () => void; busy: boolean };
  setTrusted: (userId: string, trusted: boolean) => Promise<void>;
  retry: (deliveryId: string) => Promise<void>;
}

/** Tab and loan filter live in the URL (?tab=loans&status=overdue), like the tools filter. */
export function useAdminVM(): AdminVM {
  const pathname = usePathname();
  const params = useSearchParams();
  const today = useToday();

  const rawTab = params.get("tab");
  const tab: AdminTab = isAdminTab(rawTab) ? rawTab : "loans";
  const rawFilter = params.get("status");
  const filter: LoanFilter = isLoanFilter(rawFilter) ? rawFilter : "all";

  const loans = useQuery(api.presentation.admin.loans, tab === "loans" ? { today, filter: filter === "all" ? undefined : filter } : "skip");
  const tools = useQuery(api.presentation.admin.tools, tab === "tools" ? { today } : "skip");
  const users = useQuery(api.presentation.admin.users, tab === "users" ? {} : "skip");
  // Always fetched: the tab shows a count so failures are noticed from anywhere.
  const deliveries = useQuery(api.presentation.admin.failedDeliveries, {});

  const removeTool = useMutation(api.presentation.admin.removeTool);
  const setTrustedLender = useMutation(api.presentation.admin.setTrustedLender);
  const retryDelivery = useMutation(api.presentation.admin.retryFailedDelivery);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useNotice();
  const [error, setError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  async function run(id: string, action: () => Promise<unknown>, success: string) {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(success);
      return true;
    } catch (e) {
      setError(toUserError(e).message);
      return false;
    } finally {
      setBusyId(null);
    }
  }

  const removing = tools?.find((t) => t.id === removingId) ?? null;

  return {
    tab,
    tabs: ADMIN_TABS.map((t) => ({
      id: t.id,
      label: t.label,
      href: `${pathname}?tab=${t.id}`,
      selected: t.id === tab,
      count: t.id === "deliveries" ? deliveries?.length : undefined,
    })),
    loanFilters: LOAN_FILTERS.map((f) => ({
      id: f.id,
      label: f.label,
      href: f.id === "all" ? `${pathname}?tab=loans` : `${pathname}?tab=loans&status=${f.id}`,
      selected: f.id === filter,
    })),
    loans: loans?.map((l) => toAdminLoanRow(l, today)),
    tools: tools?.map(toAdminToolRow),
    users: users?.map(toAdminUserRow),
    deliveries: deliveries?.map(toDeliveryRow),
    busyId,
    notice,
    error,

    askRemove: (toolId) => {
      setError(null);
      setRemovingId(toolId);
    },
    confirmRemove: removing && {
      toolName: removing.name,
      owner: removing.ownerName,
      busy: busyId === removing.id,
      cancel: () => setRemovingId(null),
      confirm: async () => {
        const ok = await run(removing.id, () => removeTool({ toolId: removing.id }), `"${removing.name}" was removed.`);
        if (ok) setRemovingId(null);
      },
    },
    setTrusted: async (userId, trusted) => {
      const name = users?.find((u) => u.id === userId)?.name ?? "This person";
      await run(
        userId,
        () => setTrustedLender({ userId: userId as Id<"users">, trusted }),
        trusted ? `${name} is now a Trusted Lender.` : `${name} is no longer a Trusted Lender.`,
      );
    },
    retry: async (deliveryId) => {
      await run(
        deliveryId,
        () => retryDelivery({ deliveryId: deliveryId as Id<"outbox"> }),
        "Queued for another delivery attempt.",
      );
    },
  };
}
