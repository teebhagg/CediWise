import * as Haptics from "expo-haptics";
import { withTimeout } from "@/utils/withTimeout";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useAuth } from "../../../hooks/useAuth";
import { useBudget } from "../../../hooks/useBudget";
import { useProfileVitals } from "../../../hooks/useProfileVitals";
import { useTaxConfig } from "../../../hooks/useTaxConfig";
import { useBudgetStore } from "../../../stores/budgetStore";
import { useProfileVitalsStore } from "../../../stores/profileVitalsStore";
import { profileHomeState } from "../../../utils/profileHomeState";
import { useVaultStore } from "../../../stores/vaultStore";
import { waitWhile } from "../../../utils/waitWhile";
import type {
  BudgetCategory,
  BudgetState,
  BudgetTransaction,
} from "../../../types/budget";
import { computeGhanaTax2026Monthly } from "../../../utils/ghanaTax";
import type { BudgetTotals, IncomeTaxSummary } from "./types";

/** User shape from auth (matches useAuth stored user). */
export type HomeScreenUser = {
  id: string;
  email: string;
  phone?: string;
  name?: string;
  avatar?: string;
  lastLogin: string;
} | null;

export interface UseHomeScreenStateReturn {
  // Auth / user
  user: HomeScreenUser;
  headerTitle: string;
  headerCollapsedTitle: string;
  headerSubtitle: string;
  authLoading: boolean;
  /** True while auth or initial profile/budget load; show VitalHeroSkeleton when true. */
  isHomeLoading: boolean;
  budgetLoadError: boolean;
  budgetRemoteError: string | null;
  profileLoadError: string | null;
  /** True when profile could not be loaded and no cached profile is available. */
  profileUnavailable: boolean;
  /** True when user has completed vitals setup (profile + cycle). */
  setupCompleted: boolean;
  handleProfilePress: () => void;

  // Budget
  budgetState: BudgetState | null;
  budgetTotals: BudgetTotals | null;
  showBudgetSnapshot: boolean;
  activeCycleId: string | null;
  cycleCategories: BudgetCategory[];
  recentExpenses: BudgetTransaction[];
  addTransaction: (params: {
    amount: number;
    note?: string;
    bucket: "needs" | "wants" | "savings";
    categoryId?: string | null;
  }) => Promise<{ wouldExceedNeeds?: boolean }>;
  submitBatchTransactions: () => Promise<{
    count: number;
    success: boolean;
    mutationIds: string[];
  }>;
  reload: () => Promise<void>;

  // Income / salary
  incomeTaxSummary: IncomeTaxSummary;
  salary: string;
  setSalary: (value: string) => void;
  estimateTaxEnabled: boolean;
  setEstimateTaxEnabled: (
    value: boolean | ((prev: boolean) => boolean)
  ) => void;
  vitalsSnapshot: {
    stable_salary?: number;
    auto_tax?: boolean;
    setup_completed?: boolean;
  } | null;

  // Refresh
  refreshing: boolean;
  handleRefresh: () => Promise<void>;
  silentRefresh: () => Promise<void>;

  // Expense modal
  showExpenseModal: boolean;
  setShowExpenseModal: (value: boolean) => void;

}

export function useHomeScreenState(): UseHomeScreenStateReturn {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const profileVitals = useProfileVitals(user?.id);
  const taxConfig = useTaxConfig();
  const budgetLoading = useBudgetStore((s) => s.isLoading);
  const budgetLoadError = useBudgetStore((s) => s.loadError);
  const budgetUserId = useBudgetStore((s) => s.userId);
  const budgetRemoteError = useBudgetStore((s) => s.remoteLoadError);
  const profileLoadError = useProfileVitalsStore((s) => s.lastError);
  const {
    state: budgetState,
    totals: budgetTotals,
    addTransaction,
    submitBatchTransactions,
    syncNow,
    hydrateFromRemote,
    reload,
  } = useBudget(user?.id);

  const [salary, setSalary] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [estimateTaxEnabled, setEstimateTaxEnabled] = useState(true);

  const activeCycleId = useMemo(() => {
    const sorted = [...(budgetState?.cycles ?? [])].sort(
      (a, b) =>
        new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
    );
    return sorted[0]?.id ?? null;
  }, [budgetState?.cycles]);

  const cycleCategories = useMemo(() => {
    if (!budgetState || !activeCycleId) return [];
    return budgetState.categories.filter((c) => c.cycleId === activeCycleId && !c.isArchived);
  }, [activeCycleId, budgetState]);

  const recentExpenses = useMemo(() => {
    if (!budgetState || !activeCycleId) return [];
    return [...budgetState.transactions]
      .filter((t) => t.cycleId === activeCycleId)
      .sort(
        (a, b) =>
          new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
      )
      .slice(0, 6);
  }, [activeCycleId, budgetState]);

  const incomeSources = useMemo(
    () => budgetState?.incomeSources ?? [],
    [budgetState?.incomeSources]
  );

  useEffect(() => {
    const v = profileVitals.vitals;
    if (v?.setup_completed) {
      setEstimateTaxEnabled(v.auto_tax);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileVitals.vitals?.setup_completed]);

  const incomeMode = useMemo(() => {
    if (incomeSources.length > 0) return "sources" as const;
    const v = profileVitals.vitals;
    if (v?.setup_completed && (v.stable_salary ?? 0) > 0)
      return "vitals" as const;
    return "manual" as const;
  }, [incomeSources.length, profileVitals.vitals]);

  const incomeTaxSummary = useMemo((): IncomeTaxSummary => {
    if (incomeMode === "sources") {
      const gross = incomeSources.reduce((s, src) => s + (src.amount ?? 0), 0);
      const breakdowns = incomeSources.map((src) => {
        const taxable =
          estimateTaxEnabled && src.type === "primary" && !!src.applyDeductions;
        const tax = taxable
          ? computeGhanaTax2026Monthly(src.amount, taxConfig)
          : { ssnit: 0, nhifTransfer: 0, paye: 0, netTakeHome: src.amount };
        return { src, taxable, tax };
      });
      const totalSsnit = breakdowns.reduce((s, b) => s + b.tax.ssnit, 0);
      const totalNhifTransfer = breakdowns.reduce((s, b) => s + b.tax.nhifTransfer, 0);
      const totalPaye = breakdowns.reduce((s, b) => s + b.tax.paye, 0);
      const net = estimateTaxEnabled
        ? budgetTotals?.monthlyNetIncome ??
          breakdowns.reduce((s, b) => s + b.tax.netTakeHome, 0)
        : gross;
      const deductions = estimateTaxEnabled ? totalSsnit + totalPaye : 0;
      return {
        mode: "sources",
        gross,
        net,
        deductions,
        totalSsnit,
        totalNhifTransfer,
        totalPaye,
        breakdowns,
      };
    }

    const v = profileVitals.vitals;
    const gross =
      incomeMode === "vitals" ? v?.stable_salary ?? 0 : parseFloat(salary) || 0;
    const applyTax =
      estimateTaxEnabled && (incomeMode === "manual" ? true : !!v?.auto_tax);
    const base = computeGhanaTax2026Monthly(gross, taxConfig);
    const ssnit = applyTax ? base.ssnit : 0;
    const nhifTransfer = applyTax ? base.nhifTransfer : 0;
    const paye = applyTax ? base.paye : 0;
    const netTakeHome = applyTax ? base.netTakeHome : gross;
    return {
      mode: incomeMode,
      gross,
      net: netTakeHome,
      deductions: ssnit + paye,
      totalSsnit: ssnit,
      totalNhifTransfer: nhifTransfer,
      totalPaye: paye,
      breakdowns: [],
    };
  }, [
    budgetTotals?.monthlyNetIncome,
    estimateTaxEnabled,
    incomeMode,
    incomeSources,
    profileVitals.vitals,
    salary,
    taxConfig,
  ]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    const start = Date.now();
    try {
      await syncNow();
      await Promise.all([
        withTimeout(hydrateFromRemote({ force: true }), 8_000).catch(() => undefined),
        withTimeout(profileVitals.refresh({ force: true }), 6_000).catch(() => undefined),
        withTimeout(useVaultStore.getState().refreshFromRemote(), 6_000).catch(() => undefined),
      ]);
      await reload();
    } finally {
      await waitWhile(
        () =>
          useBudgetStore.getState().isLoading ||
          useProfileVitalsStore.getState().isLoading ||
          useVaultStore.getState().isLoading,
        { timeoutMs: 6_000, intervalMs: 48 },
      );
      const elapsed = Date.now() - start;
      if (elapsed < 300) {
        await new Promise((r) => setTimeout(r, 300 - elapsed));
      }
      setRefreshing(false);
    }
  }, [syncNow, hydrateFromRemote, profileVitals, reload]);

  /** Same sync as the pull gesture, without the loader. Used when the screen regains focus. */
  const silentRefresh = useCallback(async () => {
    try {
      await syncNow();
      await withTimeout(hydrateFromRemote({ force: true }), 8_000).catch(() => undefined);
      await profileVitals.refresh({ force: true });
      await reload();
      await useVaultStore.getState().refreshFromRemote();
    } catch {
      // Silent: the screen keeps its last loaded state.
    }
  }, [syncNow, hydrateFromRemote, profileVitals, reload]);

  const handleProfilePress = useCallback(async () => {
    try {
      await Haptics.selectionAsync();
    } catch {
      // ignore
    }
    router.push("/profile");
  }, [router]);

  const firstName = user?.name?.trim().split(/\s+/)[0];
  const headerTitle = "CediWise";
  const headerCollapsedTitle = headerTitle;
  const headerSubtitle = firstName
    ? `Welcome back, ${firstName}`
    : "Here's your financial overview";

  const showBudgetSnapshot = !!(
    budgetState?.prefs?.paydayDay &&
    (budgetState?.incomeSources?.length ?? 0) > 0 &&
    budgetTotals
  );

  const profileState = profileHomeState({ isLoading: profileVitals.isLoading, vitals: profileVitals.vitals });
  const profileUnavailable = profileState === "unavailable";
  const isHomeLoading = authLoading || profileVitals.isLoading || (!!user?.id && (budgetLoading || budgetUserId !== user.id));
  const setupCompleted = profileState === "ready";

  return {
    user: user ?? null,
    headerTitle,
    headerCollapsedTitle,
    headerSubtitle,
    authLoading,
    isHomeLoading,
    budgetLoadError,
    budgetRemoteError,
    profileLoadError,
    profileUnavailable,
    setupCompleted,
    handleProfilePress,
    budgetState,
    budgetTotals,
    showBudgetSnapshot,
    activeCycleId,
    cycleCategories,
    recentExpenses,
    addTransaction,
    submitBatchTransactions,
    reload,
    incomeTaxSummary,
    salary,
    setSalary,
    estimateTaxEnabled,
    setEstimateTaxEnabled,
    vitalsSnapshot: profileVitals.vitals,
    refreshing,
    handleRefresh,
    silentRefresh,
    showExpenseModal,
    setShowExpenseModal,
  };
}
