import type { BudgetEngineMode } from "../types/budget";

export const BUDGET_ENGINE_MODES: BudgetEngineMode[] = [
  "recommend_only",
  "auto_apply_safe_rules",
  "manual_off",
];

export function normalizeBudgetEngineMode(
  value?: string | null
): BudgetEngineMode {
  if (value === "recommend_only") return "recommend_only";
  if (value === "manual_off") return "manual_off";
  return "auto_apply_safe_rules";
}

export function isAutoApplySafeRules(mode?: BudgetEngineMode | null): boolean {
  return normalizeBudgetEngineMode(mode ?? null) === "auto_apply_safe_rules";
}

export function shouldShowBudgetEngineRecommendations(
  mode?: BudgetEngineMode | null
): boolean {
  return normalizeBudgetEngineMode(mode ?? null) !== "manual_off";
}

export function getBudgetEngineModeLabel(
  mode?: BudgetEngineMode | null
): string {
  switch (normalizeBudgetEngineMode(mode ?? null)) {
    case "recommend_only":
      return "Recommend only";
    case "manual_off":
      return "Manual / off";
    case "auto_apply_safe_rules":
    default:
      return "Auto-apply safe rules";
  }
}

/**
 * The mode behind the two Automation switches. Moving money automatically needs
 * suggestions, so turning it on turns them on, and turning suggestions off stops it.
 */
export function modeAfterSwitch(
  mode: BudgetEngineMode,
  which: "autoSave" | "suggestions",
  on: boolean,
): BudgetEngineMode {
  if (which === "autoSave") {
    if (on) return "auto_apply_safe_rules";
    return mode === "manual_off" ? "manual_off" : "recommend_only";
  }
  if (!on) return "manual_off";
  return mode === "manual_off" ? "recommend_only" : mode;
}

export function isBudgetEngineMode(value: unknown): value is BudgetEngineMode {
  return value === "recommend_only" || value === "auto_apply_safe_rules" || value === "manual_off";
}

/**
 * The account's choice wins, unless this phone has a change still waiting to upload
 * or the account has none. `backfill` is a choice made before it was saved to accounts.
 */
export function resolveEngineMode(
  remote: BudgetEngineMode | undefined,
  local: BudgetEngineMode | null | undefined,
  pendingUpload: boolean,
): { mode: BudgetEngineMode; backfill: BudgetEngineMode | null } {
  const onPhone = normalizeBudgetEngineMode(local ?? null);
  if (pendingUpload) return { mode: onPhone, backfill: null };
  if (remote) return { mode: remote, backfill: null };
  return { mode: onPhone, backfill: onPhone === "auto_apply_safe_rules" ? null : onPhone };
}

/**
 * True when a queued profile write changes budget settings. Cash-flow and vault
 * writes also queue upsert_profile, but they must not override the remote mode.
 */
export function hasPendingBudgetSettingsUpload(
  items: ReadonlyArray<{ kind: string; payload: Record<string, unknown> }>,
): boolean {
  return items.some(
    (item) =>
      item.kind === "upsert_profile" &&
      ("budget_engine_mode" in item.payload || "payday_day" in item.payload || "interests" in item.payload),
  );
}
