import { useAuth } from "@/hooks/useAuth";
import {
  useDebtStore,
  type AddDebtParams,
  type UpdateDebtParams,
} from "@/stores/debtStore";
import type { Debt, DebtPayment } from "@/types/budget";
import type { DebtPaymentDetails } from "@/stores/debtStore";
import {
  calculateLongestPrincipalOnlyPayoffMonths,
  calculatePrincipalOnlyPayoffDate,
} from "@/utils/debtPayoff";
import { useCallback, useEffect, useMemo } from "react";

export type { AddDebtParams, UpdateDebtParams };

export type DebtInsights = {
  totalDebt: number;
  totalMonthlyPayment: number;
  averageInterestRate: number;
  projectedPayoffMonths: number | null;
  debtToIncomeRatio: number | null;
};

export type UseDebtsReturn = {
  debts: Debt[];
  payments: DebtPayment[];
  paymentHistoryError: string | null;
  isLoading: boolean;
  error: string | null;
  insights: DebtInsights;
  addDebt: (params: AddDebtParams) => Promise<void>;
  updateDebt: (id: string, params: UpdateDebtParams) => Promise<void>;
  deleteDebt: (id: string) => Promise<void>;
  recordPayment: (id: string, amount: number, details: DebtPaymentDetails, paymentId?: string) => Promise<DebtPayment>;
  voidPayment: (paymentId: string) => Promise<DebtPayment>;
  calculatePayoffDate: (debt: Debt) => string | null;
  getActiveDebts: () => Debt[];
  refresh: () => Promise<void>;
};

export function useDebts(monthlyIncome?: number): UseDebtsReturn {
  const { user } = useAuth();
  const store = useDebtStore();
  const ownsData = store.userId === (user?.id ?? null);
  const debts = ownsData ? store.debts : [];
  const payments = ownsData ? store.payments : [];
  const paymentHistoryError = ownsData ? store.paymentHistoryError : null;
  const isLoading = !ownsData || store.isLoading;
  const error = ownsData ? store.error : null;
  const { loadDebts, addDebt, updateDebt, deleteDebt, recordPayment, voidPayment } = store;

  useEffect(() => {
    void useDebtStore.getState().initForUser(user?.id ?? null);
  }, [user?.id]);

  const getActiveDebts = useCallback((): Debt[] => {
    return debts.filter((debt) => debt.isActive);
  }, [debts]);

  const calculatePayoffDate = useCallback((debt: Debt): string | null => {
    return calculatePrincipalOnlyPayoffDate(debt);
  }, []);

  const insights = useMemo((): DebtInsights => {
    const activeDebts = debts.filter((d) => d.isActive);
    const totalDebt = activeDebts.reduce(
      (sum, debt) => sum + debt.remainingAmount,
      0
    );
    const totalMonthlyPayment = activeDebts.reduce(
      (sum, debt) => sum + debt.monthlyPayment,
      0
    );
    const debtsWithInterest = activeDebts.filter(
      (d) => d.interestRate != null
    );
    const averageInterestRate =
      debtsWithInterest.length > 0
        ? debtsWithInterest.reduce(
            (sum, debt) => sum + (debt.interestRate || 0),
            0
          ) / debtsWithInterest.length
        : 0;
    const projectedPayoffMonths = calculateLongestPrincipalOnlyPayoffMonths(activeDebts);
    const hasOnlyMonthlySchedules = activeDebts.every(
      (debt) => (debt.repaymentFrequency ?? "monthly") === "monthly",
    );
    const debtToIncomeRatio =
      monthlyIncome != null && monthlyIncome > 0 && hasOnlyMonthlySchedules
        ? totalMonthlyPayment / monthlyIncome
        : null;

    return {
      totalDebt,
      totalMonthlyPayment,
      averageInterestRate,
      projectedPayoffMonths,
      debtToIncomeRatio,
    };
  }, [debts, monthlyIncome]);

  const refresh = useCallback(async () => {
    await useDebtStore.getState().loadDebts();
  }, []);

  // Stale history heals itself: retry in the background with backoff, so the user never has to pull to refresh.
  const historyStale = Boolean(paymentHistoryError);
  useEffect(() => {
    if (!historyStale) return;
    const delays = [4_000, 12_000, 30_000, 60_000];
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (attempt >= delays.length) return;
      timer = setTimeout(() => {
        attempt += 1;
        void useDebtStore.getState().loadDebts().finally(() => {
          if (useDebtStore.getState().paymentHistoryError) schedule();
        });
      }, delays[attempt]);
    };
    schedule();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [historyStale]);

  return {
    debts,
    payments,
    paymentHistoryError,
    isLoading,
    error,
    insights,
    addDebt,
    updateDebt,
    deleteDebt,
    recordPayment,
    voidPayment,
    calculatePayoffDate,
    getActiveDebts,
    refresh,
  };
}
