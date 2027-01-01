import type { TagTone } from "@/components/ui/Tag";
import type { AdminLoanDTO, AdminToolDTO, AdminUserDTO, FailedDeliveryDTO } from "@/convex/presentation/mappers";
import { formatRange } from "@/lib/dates";
import { CATEGORY_LABELS } from "@/lib/labels";

export const ADMIN_TABS = [
  { id: "loans", label: "Loans" },
  { id: "tools", label: "Listings" },
  { id: "users", label: "People" },
  { id: "deliveries", label: "Failed deliveries" },
] as const;
export type AdminTab = (typeof ADMIN_TABS)[number]["id"];
export const isAdminTab = (v: string | null): v is AdminTab => ADMIN_TABS.some((t) => t.id === v);

export const LOAN_FILTERS = [
  { id: "all", label: "All" },
  { id: "overdue", label: "Overdue" },
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
  { id: "returned", label: "Returned" },
  { id: "declined", label: "Declined" },
  { id: "cancelled", label: "Cancelled" },
] as const;
export type LoanFilter = (typeof LOAN_FILTERS)[number]["id"];
export const isLoanFilter = (v: string | null): v is LoanFilter => LOAN_FILTERS.some((f) => f.id === v);

const LOAN_STATUS: Record<AdminLoanDTO["status"], { label: string; tone: TagTone }> = {
  pending: { label: "Pending", tone: "amber" },
  approved: { label: "Approved", tone: "green" },
  overdue: { label: "Overdue", tone: "red" },
  declined: { label: "Declined", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  returned: { label: "Returned", tone: "blue" },
};

export interface AdminLoanRow {
  id: string;
  tool: string;
  lender: string;
  borrower: string;
  dates: string;
  status: { label: string; tone: TagTone };
  overdueNote: string | null;
}

export const toAdminLoanRow = (l: AdminLoanDTO, today: string): AdminLoanRow => ({
  id: l.id,
  tool: l.toolName,
  lender: l.ownerName,
  borrower: l.borrowerName,
  dates: formatRange(l.startDate, l.endDate, today),
  status: LOAN_STATUS[l.status],
  overdueNote: l.daysOverdue > 0 ? `${l.daysOverdue} ${l.daysOverdue === 1 ? "day" : "days"} late` : null,
});

export interface AdminToolRow {
  id: string;
  name: string;
  category: string;
  owner: string;
  ownerTrusted: boolean;
  availability: { label: string; tone: TagTone };
}

export const toAdminToolRow = (t: AdminToolDTO): AdminToolRow => ({
  id: t.id,
  name: t.name,
  category: CATEGORY_LABELS[t.category],
  owner: t.ownerName,
  ownerTrusted: t.ownerTrusted,
  availability: t.available ? { label: "Available", tone: "green" } : { label: "On loan", tone: "neutral" },
});

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  trusted: boolean;
}

export const toAdminUserRow = (u: AdminUserDTO): AdminUserRow => ({
  id: u.id,
  name: u.name,
  email: u.email ?? "No email",
  isAdmin: u.role === "admin",
  trusted: u.trustedLender,
});

export interface DeliveryRow {
  id: string;
  event: string;
  loanId: string;
  attempts: string;
  lastError: string;
  when: string;
}

const EVENT_LABELS: Record<FailedDeliveryDTO["type"], string> = {
  "loan.requested": "New request",
  "loan.approved": "Approved",
  "loan.declined": "Declined",
  "loan.cancelled": "Cancelled",
  "loan.returned": "Returned",
};

const WHEN = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export const toDeliveryRow = (d: FailedDeliveryDTO): DeliveryRow => ({
  id: d.id,
  event: EVENT_LABELS[d.type],
  loanId: d.loanId,
  attempts: `${d.attempts}`,
  lastError: [d.lastStatus ? `HTTP ${d.lastStatus}` : null, d.lastError].filter(Boolean).join(" · ") || "No response",
  when: `${WHEN.format(d.createdAt)} UTC`,
});
