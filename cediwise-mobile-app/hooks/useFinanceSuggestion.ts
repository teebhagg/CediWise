import { useAuth } from "@/hooks/useAuth";
import { useBudget } from "@/hooks/useBudget";
import { useDebts } from "@/hooks/useDebts";
import {
  buildFinanceSuggestions,
  type FinanceSuggestion,
} from "@/utils/financeSuggestions";
import {
  dismissFinanceSuggestion,
  hideFinanceSuggestionUntil,
  isDismissed,
  loadFinanceDismissals,
} from "@/utils/financeSuggestionDismissals";
import { addDays, type DismissedPatterns } from "@/utils/smeRecurringPatterns";
import moment from "moment";
import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * The top budget or debt suggestion for this user, hidden when dismissed.
 * Reads the same budget and debt data the rest of the app uses. Applying a
 * suggestion goes through the existing budget and debt actions.
 */
export type FinanceFocus = "budget" | "debt" | "all";

/**
 * `focus` picks which kind of task this screen leads with: budget screens show limit
 * changes, the debt dashboard shows payments, and home shows whichever ranks first.
 */
export function useFinanceSuggestion(focus: FinanceFocus = "all"): {
  suggestion: FinanceSuggestion | null;
  daysLeft: number | null;
  interestRateFor: (debtId: string) => number | null;
  dismiss: () => void;
  applyLimit: (categoryId: string, newLimit: number) => Promise<void>;
  recordPayment: (debtId: string, amount: number) => Promise<void>;
  settle: (s: FinanceSuggestion) => Promise<void>;
} {
  const { user } = useAuth();
  const budget = useBudget(user?.id);
  const debtsHook = useDebts(budget.totals?.monthlyNetIncome);
  const today = moment().format("YYYY-MM-DD");
  const [dismissed, setDismissed] = useState<DismissedPatterns>({});

  useEffect(() => {
    let cancelled = false;
    void loadFinanceDismissals().then((stored) => {
      if (!cancelled) setDismissed(stored);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const cycle = budget.activeCycle;
  const cycleId = cycle?.id ?? null;

  const { categories, spentByCategoryId } = useMemo(() => {
    const state = budget.state;
    const cats = state && cycleId ? state.categories.filter((c) => c.cycleId === cycleId) : [];
    const spent: Record<string, number> = {};
    if (state && cycleId) {
      for (const t of state.transactions) {
        if (t.cycleId !== cycleId || !t.categoryId) continue;
        spent[t.categoryId] = (spent[t.categoryId] ?? 0) + Number(t.amount || 0);
      }
    }
    return { categories: cats, spentByCategoryId: spent };
  }, [budget.state, cycleId]);

  const suggestions = useMemo(
    () =>
      buildFinanceSuggestions({
        today,
        cycle: cycle ? { startDate: cycle.startDate, endDate: cycle.endDate } : null,
        categories: categories.map((c) => ({
          id: c.id,
          name: c.name,
          limitAmount: c.limitAmount,
          isArchived: c.isArchived,
        })),
        spentByCategoryId,
        debts: debtsHook.debts,
      }),
    [today, cycle, categories, spentByCategoryId, debtsHook.debts],
  );

  const suggestion = useMemo(
    () =>
      suggestions.find(
        (s) =>
          !isDismissed(dismissed, s.id, today) &&
          (focus === "all" || (focus === "budget" ? s.kind === "raise_limit" : s.kind === "record_payment")),
      ) ?? null,
    [suggestions, dismissed, today, focus],
  );

  const daysLeft = cycle ? Math.max(0, moment(cycle.endDate).diff(moment(today), "days")) : null;

  const interestRateFor = useCallback(
    (debtId: string) => debtsHook.debts.find((d) => d.id === debtId)?.interestRate ?? null,
    [debtsHook.debts],
  );

  const dismiss = useCallback(() => {
    if (!suggestion) return;
    void dismissFinanceSuggestion(dismissed, suggestion.id, today).then(setDismissed);
  }, [suggestion, dismissed, today]);

  const applyLimit = useCallback(
    async (categoryId: string, newLimit: number) => {
      await budget.updateCategoryLimit(categoryId, newLimit);
    },
    [budget],
  );

  const recordPayment = useCallback(
    async (debtId: string, amount: number) => {
      if (!cycleId) throw new Error("Set up a budget cycle before recording a debt payment.");
      const paymentCategory = categories.find((c) => c.name === "Debt Payments");
      await debtsHook.recordPayment(debtId, amount, {
        cycleId,
        categoryId: paymentCategory?.id ?? null,
        occurredAt: new Date().toISOString(),
        interestRateAtPayment: interestRateFor(debtId),
      });
    },
    [cycleId, categories, debtsHook, interestRateFor],
  );

  /**
   * Call after the user acted on `s`. A due payment stays hidden until its date has passed;
   * everything else stays hidden for 30 days, so the same task is not offered again straight away.
   */
  const settle = useCallback(
    async (s: FinanceSuggestion) => {
      const dueDate =
        s.kind === "record_payment" && s.reason === "due"
          ? debtsHook.debts.find((d) => d.id === s.debtId)?.nextPaymentDate ?? null
          : null;
      const until = dueDate && dueDate >= today ? dueDate : addDays(today, 30);
      if (!until) return;
      setDismissed(await hideFinanceSuggestionUntil(dismissed, s.id, until));
    },
    [debtsHook.debts, dismissed, today],
  );

  return { suggestion, daysLeft, interestRateFor, dismiss, applyLimit, recordPayment, settle };
}
