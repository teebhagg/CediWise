import { useSMELedgerStore } from "@/stores/smeLedgerStore";
import type { TransactionType } from "@/types/sme";
import { dismissPattern, loadDismissals } from "@/utils/smeSuggestionDismissals";
import { detectRecurringPatterns, selectPattern, type DismissedPatterns, type RecurringPattern } from "@/utils/smeRecurringPatterns";
import moment from "moment";
import { useCallback, useEffect, useMemo, useState } from "react";

export type TaskSuggestionOptions = {
  /** Only suggest this kind of entry (for example, the type the form or filter is set to). */
  type?: TransactionType;
  /** Hide the suggestion when the user is already entering this description. */
  excludeDescription?: string;
};

/**
 * The strongest recurring pattern for this screen's current state that the user has not dismissed.
 * Recomputed as the ledger, the screen filter, or the form changes. Computed locally; no network, no AI call.
 */
export function useSmeTaskSuggestion(options: TaskSuggestionOptions = {}): {
  pattern: RecurringPattern | null;
  dismiss: () => void;
} {
  const { type, excludeDescription } = options;
  const transactions = useSMELedgerStore((s) => s.transactions);
  const [dismissed, setDismissed] = useState<DismissedPatterns>({});
  const today = moment().format("YYYY-MM-DD");

  useEffect(() => {
    let cancelled = false;
    void loadDismissals().then((stored) => {
      if (!cancelled) setDismissed(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const pattern = useMemo(
    () => selectPattern(detectRecurringPatterns(transactions, today, dismissed), { type, excludeDescription }),
    [transactions, today, dismissed, type, excludeDescription],
  );

  const dismiss = useCallback(() => {
    if (!pattern) return;
    void dismissPattern(dismissed, pattern.key, today).then(setDismissed);
  }, [pattern, dismissed, today]);

  return { pattern, dismiss };
}
