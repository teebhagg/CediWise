import type { BudgetTemplate } from "./budgetTemplates";

export type BudgetSplit = {
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
};

export function isValidBudgetSplit(value: unknown): value is BudgetSplit {
  if (!value || typeof value !== "object") return false;
  const split = value as Record<string, unknown>;
  const values = [split.needsPct, split.wantsPct, split.savingsPct];
  return values.every((part) => typeof part === "number" && Number.isFinite(part) && part >= 0 && part <= 1) &&
    Math.abs((values as number[]).reduce((sum, part) => sum + part, 0) - 1) < 0.001;
}

/**
 * The single source for the wizard's split, so the preview matches what is saved.
 * Order: user edit, AI suggestion, named template, then engine result.
 */
export function resolveBudgetSplit(
  aiSplit: BudgetSplit | null,
  template: BudgetTemplate,
  computed: BudgetSplit,
  customSplit: BudgetSplit | null = null,
): BudgetSplit {
  const selected = customSplit && isValidBudgetSplit(customSplit) ? customSplit : null;
  return selected ?? {
    needsPct: aiSplit?.needsPct ?? template.needsPct ?? computed.needsPct,
    wantsPct: aiSplit?.wantsPct ?? template.wantsPct ?? computed.wantsPct,
    savingsPct: aiSplit?.savingsPct ?? template.savingsPct ?? computed.savingsPct,
  };
}
