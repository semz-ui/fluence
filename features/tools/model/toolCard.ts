import type { TagTone } from "@/components/ui/Tag";
import type { ToolDTO } from "@/convex/presentation/mappers";
import { CATEGORY_LABELS, CONDITION_LABELS } from "./labels";

/** Everything a tool card needs, already formatted. Views render this as-is. */
export interface ToolCardVM {
  id: string;
  name: string;
  categoryLabel: string;
  conditionLabel: string;
  description: string;
  availability: { label: string; tone: TagTone };
  lenderTrusted: boolean;
  isMine: boolean;
}

export function toToolCardVM(tool: ToolDTO): ToolCardVM {
  return {
    id: tool.id,
    name: tool.name,
    categoryLabel: CATEGORY_LABELS[tool.category],
    conditionLabel: CONDITION_LABELS[tool.condition],
    description: tool.description,
    availability: tool.available ? { label: "Available", tone: "green" } : { label: "On loan", tone: "neutral" },
    lenderTrusted: tool.lenderTrusted,
    isMine: tool.isMine,
  };
}
