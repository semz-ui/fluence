import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { Tag } from "@/components/ui/Tag";
import { TRUSTED_LENDER_MEANING } from "../model/labels";
import type { ToolCardVM } from "../model/toolCard";

/** One tool. `actions` lets each screen add its own buttons (edit/delete, ask to borrow). */
export function ToolCard({ card, actions }: { card: ToolCardVM; actions?: ReactNode }) {
  return (
    <Card className="flex h-full flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold leading-tight">{card.name}</h3>
          <p className="mt-0.5 text-sm text-muted">
            {card.categoryLabel} · {card.conditionLabel}
          </p>
        </div>
        <Tag tone={card.availability.tone}>{card.availability.label}</Tag>
      </div>

      {card.description && <p className="text-sm">{card.description}</p>}

      <div className="mt-auto flex flex-wrap items-center gap-2">
        {card.isMine && <Tag tone="blue">Your listing</Tag>}
        {card.lenderTrusted && (
          <span className="inline-flex items-center gap-1 text-xs text-muted" title={TRUSTED_LENDER_MEANING}>
            <Tag tone="green">Trusted Lender</Tag>
            <span className="sr-only">{TRUSTED_LENDER_MEANING}</span>
          </span>
        )}
      </div>

      {actions && <div className="flex flex-wrap gap-2 border-t border-line pt-3">{actions}</div>}
    </Card>
  );
}
