import type { LoanReader, LoanRepo, NewLoan } from "../../application/ports";
import type { LoanId, ToolId, UserId } from "../../domain/ids";
import type { IsoDate } from "../../domain/isoDate";
import type { Loan } from "../../domain/loan";
import type { Doc, Id } from "../../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../../_generated/server";
import { MAX_LIST } from "./convexToolRepo";

export function toLoan(doc: Doc<"loans">): Loan {
  return {
    id: doc._id as string as LoanId,
    toolId: doc.toolId as string as ToolId,
    ownerId: doc.ownerId as string as UserId,
    borrowerId: doc.borrowerId as string as UserId,
    startDate: doc.startDate as IsoDate,
    endDate: doc.endDate as IsoDate,
    status: doc.status,
    message: doc.message,
    createdAt: doc.createdAt,
    decidedAt: doc.decidedAt,
    returnedAt: doc.returnedAt,
    cancelledAt: doc.cancelledAt,
  };
}

/** Read side of loans: index-shaped reads only. */
export function convexLoanReader(db: DatabaseReader): LoanReader {
  return {
    async get(id) {
      // Ids can arrive from outside (reminder keys from n8n): normalize instead of trusting the shape.
      const docId = db.normalizeId("loans", id);
      const doc = docId && (await db.get("loans", docId));
      return doc ? toLoan(doc) : null;
    },
    async listByToolAndStatus(toolId, status) {
      const docs = await db
        .query("loans")
        .withIndex("by_tool_and_status", (q) => q.eq("toolId", toolId as string as Id<"tools">).eq("status", status))
        .take(MAX_LIST);
      return docs.map(toLoan);
    },
    async listByBorrowerAndStatus(borrowerId, status) {
      const docs = await db
        .query("loans")
        .withIndex("by_borrower_and_status", (q) =>
          q.eq("borrowerId", borrowerId as string as Id<"users">).eq("status", status),
        )
        .take(MAX_LIST);
      return docs.map(toLoan);
    },
    async listByOwnerAndStatus(ownerId, status) {
      const docs = await db
        .query("loans")
        .withIndex("by_owner_and_status", (q) => q.eq("ownerId", ownerId as string as Id<"users">).eq("status", status))
        .take(MAX_LIST);
      return docs.map(toLoan);
    },
    async listByStatus(status) {
      const docs = await db
        .query("loans")
        .withIndex("by_status_and_endDate", (q) => q.eq("status", status))
        .order("desc")
        .take(MAX_LIST);
      return docs.map(toLoan);
    },
    async listApprovedEndingBy(date) {
      const docs = await db
        .query("loans")
        .withIndex("by_status_and_endDate", (q) => q.eq("status", "approved").lte("endDate", date))
        .take(MAX_LIST);
      return docs.map(toLoan);
    },
  };
}

/** Which timestamp field records each status change. */
const STATUS_TIMESTAMP = {
  approved: "decidedAt",
  declined: "decidedAt",
  cancelled: "cancelledAt",
  returned: "returnedAt",
} as const;

export function convexLoanRepo(db: DatabaseWriter): LoanRepo {
  return {
    ...convexLoanReader(db),
    async insert(loan: NewLoan) {
      const id = await db.insert("loans", {
        toolId: loan.toolId as string as Id<"tools">,
        ownerId: loan.ownerId as string as Id<"users">,
        borrowerId: loan.borrowerId as string as Id<"users">,
        startDate: loan.startDate,
        endDate: loan.endDate,
        message: loan.message,
        createdAt: loan.createdAt,
        status: "pending",
      });
      return id as string as LoanId;
    },
    async updateStatus(id, status, at) {
      const field = status === "pending" ? undefined : STATUS_TIMESTAMP[status];
      await db.patch("loans", id as string as Id<"loans">, field ? { status, [field]: at } : { status });
    },
  };
}
