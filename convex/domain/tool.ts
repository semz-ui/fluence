import { invalid } from "./errors";
import type { ToolId, UserId } from "./ids";
import type { IsoDate } from "./isoDate";
import type { Loan } from "./loan";

export const CATEGORIES = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CONDITIONS = ["new", "good", "fair", "worn"] as const;
export type Condition = (typeof CONDITIONS)[number];

export const TOOL_NAME_MAX = 80;
export const TOOL_DESCRIPTION_MAX = 500;

export interface Tool {
  readonly id: ToolId;
  readonly ownerId: UserId;
  readonly name: string;
  readonly category: Category;
  readonly condition: Condition;
  readonly description: string;
  readonly isListed: boolean;
}

export interface ToolInput {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
}

/** Trims and validates user input. Category and condition shapes are checked by Convex validators. */
export function normalizeToolInput(input: ToolInput): ToolInput {
  const name = input.name.trim();
  const description = input.description.trim();
  if (name.length === 0) invalid("Enter the tool's name.", "name");
  if (name.length > TOOL_NAME_MAX) invalid(`The name must be ${TOOL_NAME_MAX} characters or fewer.`, "name");
  if (description.length > TOOL_DESCRIPTION_MAX) {
    invalid(`The description must be ${TOOL_DESCRIPTION_MAX} characters or fewer.`, "description");
  }
  return { ...input, name, description };
}

/**
 * A tool is available on `today` if it is listed and not currently out on loan.
 * "Out on loan" = an approved (not yet returned) loan that has started. That
 * includes overdue loans: the tool isn't back yet.
 */
export function isAvailable(tool: Tool, loansOfTool: readonly Loan[], today: IsoDate): boolean {
  if (!tool.isListed) return false;
  return !loansOfTool.some((l) => l.status === "approved" && l.startDate <= today);
}
