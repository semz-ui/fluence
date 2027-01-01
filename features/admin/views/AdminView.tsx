import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Tag } from "@/components/ui/Tag";
import type { AdminVM } from "../viewmodels/useAdminVM";

export function AdminView({ vm }: { vm: AdminVM }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="mt-1 text-sm text-muted">Moderate listings, see every loan, and mark Trusted Lenders.</p>
      </div>

      <nav aria-label="Admin sections" className="border-b border-line">
        <ul className="-mb-px flex flex-wrap gap-1">
          {vm.tabs.map((t) => (
            <li key={t.id}>
              <Link
                href={t.href}
                aria-current={t.selected ? "page" : undefined}
                className={`inline-flex min-h-10 items-center gap-2 border-b-2 px-3 text-sm ${
                  t.selected ? "border-accent font-semibold" : "border-transparent text-muted hover:text-fg"
                }`}
              >
                {t.label}
                {t.count ? <Tag tone="red">{t.count}</Tag> : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <p className="text-sm text-accent empty:hidden">
        {vm.notice}
      </p>
      {vm.error && (
        <p role="alert" className="rounded-md border border-danger px-3 py-2 text-sm text-danger">
          {vm.error}
        </p>
      )}

      {vm.tab === "loans" && <LoansPanel vm={vm} />}
      {vm.tab === "tools" && <ToolsPanel vm={vm} />}
      {vm.tab === "users" && <UsersPanel vm={vm} />}
      {vm.tab === "deliveries" && <DeliveriesPanel vm={vm} />}

      <Dialog
        open={vm.confirmRemove !== null}
        onClose={() => vm.confirmRemove?.cancel()}
        title={`Remove "${vm.confirmRemove?.toolName ?? ""}"?`}
        description={`Listed by ${vm.confirmRemove?.owner ?? ""}. It disappears from the board and any pending requests are declined. Loan history is kept.`}
      >
        {vm.confirmRemove && (
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={vm.confirmRemove.cancel} autoFocus>
              Keep listing
            </Button>
            <Button variant="danger" onClick={vm.confirmRemove.confirm} busy={vm.confirmRemove.busy} busyLabel="Removing…">
              Remove listing
            </Button>
          </div>
        )}
      </Dialog>
    </div>
  );
}

/** `empty` is the explanation shown instead of the table when there are no rows (false = has rows). */
function Table({ caption, head, children, empty, loading }: { caption: string; head: string[]; children: ReactNode; empty: string | false; loading: boolean }) {
  if (loading) return <p role="status" className="text-sm text-muted">Loading…</p>;
  if (empty) return <p className="rounded-lg border border-dashed border-line px-6 py-10 text-center text-sm text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-bg text-xs uppercase tracking-wide text-muted">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line bg-surface">{children}</tbody>
      </table>
    </div>
  );
}

const td = "px-4 py-3 align-top";

function LoansPanel({ vm }: { vm: AdminVM }) {
  return (
    <section className="flex flex-col gap-4" aria-label="Loans">
      <nav aria-label="Filter loans by status">
        <ul className="flex flex-wrap gap-2">
          {vm.loanFilters.map((f) => (
            <li key={f.id}>
              <Link
                href={f.href}
                aria-current={f.selected ? "page" : undefined}
                scroll={false}
                className={`inline-flex min-h-9 items-center rounded-full border px-3 text-sm ${
                  f.selected ? "border-accent bg-accent text-accent-fg" : "border-line bg-surface hover:bg-bg"
                }`}
              >
                {f.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Table caption="All loans" head={["Tool", "Lender", "Borrower", "Dates", "Status"]} loading={vm.loans === undefined} empty={vm.loans?.length === 0 && (vm.loanFilters.find((f) => f.selected)?.id === "all" ? "No loans yet. They appear here as soon as someone asks to borrow a tool." : "No loans match this filter. Try another status above.")}>
        {vm.loans?.map((l) => (
          <tr key={l.id}>
            <th scope="row" className={`${td} font-medium`}>{l.tool}</th>
            <td className={td}>{l.lender}</td>
            <td className={td}>{l.borrower}</td>
            <td className={td}>{l.dates}</td>
            <td className={td}>
              <Tag tone={l.status.tone}>{l.status.label}</Tag>
              {l.overdueNote && <span className="ml-2 text-xs font-semibold text-danger">{l.overdueNote}</span>}
            </td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

function ToolsPanel({ vm }: { vm: AdminVM }) {
  return (
    <Table caption="All listings" head={["Tool", "Category", "Owner", "Status", ""]} loading={vm.tools === undefined} empty={vm.tools?.length === 0 && "No tools have been listed yet."}>
      {vm.tools?.map((t) => (
        <tr key={t.id}>
          <th scope="row" className={`${td} font-medium`}>{t.name}</th>
          <td className={td}>{t.category}</td>
          <td className={td}>
            {t.owner} {t.ownerTrusted && <Tag tone="green">Trusted Lender</Tag>}
          </td>
          <td className={td}>
            <Tag tone={t.availability.tone}>{t.availability.label}</Tag>
          </td>
          <td className={`${td} text-right`}>
            <Button variant="ghost" onClick={() => vm.askRemove(t.id)} aria-label={`Remove ${t.name}`}>
              Remove
            </Button>
          </td>
        </tr>
      ))}
    </Table>
  );
}

function UsersPanel({ vm }: { vm: AdminVM }) {
  return (
    <section className="flex flex-col gap-3" aria-label="People">
      <p className="text-sm text-muted">
        Trusted Lender is a badge borrowers see on a lender&apos;s tools. It means an admin vouches for their lending history; it
        isn&apos;t an identity check.
      </p>
      <Table caption="People" head={["Name", "Email", "Role", "Trusted Lender"]} loading={vm.users === undefined} empty={vm.users?.length === 0 && "No one has signed in yet."}>
        {vm.users?.map((u) => (
          <tr key={u.id}>
            <th scope="row" className={`${td} font-medium`}>{u.name}</th>
            <td className={`${td} text-muted`}>{u.email}</td>
            <td className={td}>{u.isAdmin ? <Tag tone="blue">Admin</Tag> : "Member"}</td>
            <td className={td}>
              <label className="inline-flex min-h-10 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  role="switch"
                  className="size-5 accent-[var(--accent)]"
                  checked={u.trusted}
                  disabled={vm.busyId === u.id}
                  onChange={(e) => vm.setTrusted(u.id, e.target.checked)}
                  aria-label={`Trusted Lender: ${u.name}`}
                />
                <span>{u.trusted ? "Trusted" : "Not marked"}</span>
              </label>
            </td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

function DeliveriesPanel({ vm }: { vm: AdminVM }) {
  return (
    <section className="flex flex-col gap-3" aria-label="Failed deliveries">
      <p className="text-sm text-muted">
        Notifications to n8n that failed after every retry. Fix the cause (n8n down, wrong secret), then retry. Each retry
        reuses the same event id, so nobody gets notified twice.
      </p>
      <Table caption="Failed deliveries" head={["Event", "Loan", "Attempts", "Last error", "Created", ""]} loading={vm.deliveries === undefined} empty={vm.deliveries?.length === 0 && "No failed deliveries: every loan event reached n8n."}>
        {vm.deliveries?.map((d) => (
          <tr key={d.id}>
            <th scope="row" className={`${td} font-medium`}>{d.event}</th>
            <td className={`${td} font-mono text-xs`}>{d.loanId}</td>
            <td className={td}>{d.attempts}</td>
            <td className={`${td} text-danger`}>{d.lastError}</td>
            <td className={`${td} text-muted`}>{d.when}</td>
            <td className={`${td} text-right`}>
              <Button variant="secondary" onClick={() => vm.retry(d.id)} busy={vm.busyId === d.id} busyLabel="Queuing…">
                Retry
              </Button>
            </td>
          </tr>
        ))}
      </Table>
    </section>
  );
}
