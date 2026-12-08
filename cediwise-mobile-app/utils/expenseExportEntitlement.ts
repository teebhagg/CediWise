export type PreparedExpenseExportEntitlement = {
  hasPreparedExport: boolean;
  tierLoading: boolean;
  canExportExpenses: boolean;
};

export function shouldInvalidatePreparedExpenseExport({
  hasPreparedExport,
  tierLoading,
  canExportExpenses,
}: PreparedExpenseExportEntitlement): boolean {
  return hasPreparedExport && !tierLoading && !canExportExpenses;
}

/**
 * Decides whether a prepared export may be shared or saved at confirm time.
 * The fresh server tier wins; the cached tier is only a fallback when no
 * fresh tier could be read. A downgrade must stop the share even when the
 * in-memory tier has not caught up yet.
 */
export function confirmExportAllowed(
  fresh: { canExportExpenses: boolean } | null,
  cached: boolean,
): boolean {
  return fresh ? fresh.canExportExpenses : cached;
}
