import { useConnectivity } from "@/hooks/useConnectivity";
import { useIncomePaymentsStore, type IncomePayment } from "@/stores/incomePaymentsStore";
import { useBudgetStore } from "@/stores/budgetStore";
import type { BudgetState } from "@/types/budget";
import { variableMonthInputs } from "@/utils/variableMonthInputs";
import { computeVariableMonths } from "@/utils/cycleIncome";
import { useCallback, useEffect, useMemo } from "react";

/** Sums for each varying-pay month, including changes this phone has not sent yet. Empty on fixed pay. */
export function useVariableMonths(budget: BudgetState | null) {
  const payments = useIncomePaymentsStore((s) => s.payments);
  const serverMonths = useIncomePaymentsStore((s) => s.months);
  const queued = useBudgetStore((s) => s.queue?.items);
  const inputs = useMemo(() => variableMonthInputs(budget, serverMonths, queued), [budget, serverMonths, queued]);
  const sumsFor = useCallback((rows: IncomePayment[]) => computeVariableMonths(inputs, rows), [inputs]);
  const months = useMemo(() => {
    const sums = sumsFor(payments);
    return inputs.map((input) => ({ ...input, ...sums.find((sum) => sum.cycleId === input.id)! }));
  }, [inputs, sumsFor, payments]);
  return { months, sumsFor };
}

/** Loads, syncs and changes payments for a screen that shows them. */
export function useVariableIncome(userId: string | null, budget: BudgetState | null, activeCycleId: string | null) {
  const { isConnected } = useConnectivity();
  const { payments, ready, complete, loadFailed, changeRefused, save, remove } = useIncomePaymentsStore();
  const { months, sumsFor } = useVariableMonths(budget);
  const varies = months.length > 0;
  const revision = budget?.historyCoverage?.revision;

  // Runs again when the budget changes on the server, such as a payment added on another phone.
  useEffect(() => {
    if (varies) void useIncomePaymentsStore.getState().init(userId);
  }, [varies, userId, isConnected, revision]);

  const current = months.find((month) => month.id === activeCycleId) ?? null;

  return {
    /** Payments are known: from this phone, the server, or an answer that none could be loaded. */
    hasPayments: ready || loadFailed || payments.length > 0,
    loadFailed, changeRefused, payments, months, remove,
    current,
    /** Every payment and expense behind this month's balance is known, so a correction cannot count one twice later. */
    balanceKnown: complete && current?.usedKnown === true,
    /** Saves a payment and returns this month's sums with it included. */
    save: async (payment: IncomePayment) => {
      await save(payment);
      return sumsFor([payment, ...payments.filter((item) => item.id !== payment.id)])
        .find((sum) => sum.cycleId === activeCycleId) ?? null;
    },
  };
}
