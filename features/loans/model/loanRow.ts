import type { TagTone } from "@/components/ui/Tag";
import type { LoanGroupsDTO, LoanRowDTO } from "@/convex/presentation/mappers";
import { dueLabel, formatRange } from "@/lib/dates";

export type Side = "borrower" | "lender";

/** Everything a loan row needs, already formatted. */
export interface LoanRowVM {
  id: string;
  toolName: string;
  /** "Listing removed", when the tool was deleted after the request. */
  toolNote: string | null;
  dates: string;
  status: { label: string; tone: TagTone };
  /** "Due back in 2 days" / "3 days overdue", for approved loans. */
  due: string | null;
  overdue: boolean;
  /** "Asked by Bob" / "Lent by Alice". */
  person: string;
  /** Shown only while the loan is approved (the server sends null otherwise). */
  contact: string | null;
  message: string | null;
}

const STATUS: Record<LoanRowDTO["status"], { borrower: string; lender: string; tone: TagTone }> = {
  pending: { borrower: "Waiting for owner", lender: "Needs your answer", tone: "amber" },
  approved: { borrower: "Approved", lender: "Lent out", tone: "green" },
  overdue: { borrower: "Overdue", lender: "Overdue", tone: "red" },
  declined: { borrower: "Declined", lender: "Declined", tone: "neutral" },
  cancelled: { borrower: "Cancelled", lender: "Cancelled by borrower", tone: "neutral" },
  returned: { borrower: "Returned", lender: "Returned", tone: "blue" },
};

export function toLoanRowVM(dto: LoanRowDTO, side: Side, today: string): LoanRowVM {
  const s = STATUS[dto.status];
  const active = dto.status === "approved" || dto.status === "overdue";
  return {
    id: dto.id,
    toolName: dto.toolName,
    toolNote: dto.toolDeleted ? "Listing removed" : null,
    dates: formatRange(dto.startDate, dto.endDate, today),
    status: { label: side === "borrower" ? s.borrower : s.lender, tone: s.tone },
    due: active ? dueLabel(dto.endDate, today) : null,
    overdue: dto.status === "overdue",
    person: side === "borrower" ? `Lent by ${dto.counterpart.name}` : `Asked by ${dto.counterpart.name}`,
    contact: dto.counterpart.email,
    message: dto.message,
  };
}

export interface LoanSectionsVM {
  pending: LoanRowVM[];
  approved: LoanRowVM[];
  history: LoanRowVM[];
}

export function toSections(groups: LoanGroupsDTO, side: Side, today: string): LoanSectionsVM {
  const map = (rows: LoanRowDTO[]) => rows.map((r) => toLoanRowVM(r, side, today));
  return { pending: map(groups.pending), approved: map(groups.approved), history: map(groups.history) };
}
