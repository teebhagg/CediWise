import { AIUnifiedChatPanel } from "@/components/features/ai/AIUnifiedChatPanel";
import { useBudgetScreenState } from "@/components/features/budget/useBudgetScreenState";
import { useTierContext } from "@/contexts/TierContext";
import * as Localization from "expo-localization";
import { useDebts } from "@/hooks/useDebts";
import { useBudgetStore } from "@/stores/budgetStore";
import { useDebtStore } from "@/stores/debtStore";
import type { AIActionHandlers } from "@/utils/aiActions";
import { retryOnStateRevisionChange } from "@/utils/budgetMutationBase";
import { ensureTransactionDeleted } from "@/utils/budgetMutationRecovery";
import { useAIChatFabTransitionStore } from "@/stores/aiChatFabTransitionStore";
import { useFocusEffect, useRouter, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { ActivityIndicator, BackHandler, Text, View } from "react-native";

export default function BudgetAIChatScreen() {
  const router = useRouter();
  const { user, budget, derived, ui } = useBudgetScreenState();
  const { canAccessBudget, canAccessAIChat } = useTierContext();
  const { initialMessage, context_type, draftMessage } = useLocalSearchParams<{
    initialMessage?: string;
    context_type?: "budget" | "debt";
    draftMessage?: string;
  }>();

  const {
    insights: debtInsights,
    recordPayment: saveDebtPayment,
    voidPayment,
    addDebt,
    deleteDebt,
    debts,
  } = useDebts(budget.totals?.monthlyNetIncome);

  const recordDebtPayment = useCallback(async (debtId: string, amount: number, paymentId: string) => {
    const cycleId = derived.activeCycleId ?? budget.state?.cycles[0]?.id;
    if (!cycleId) throw new Error("Set up a budget cycle before recording a debt payment.");
    const paymentCategory = budget.state?.categories.find(
      (category) => category.name === "Debt Payments" && category.cycleId === cycleId,
    );
    const interestRateAtPayment = debts.find((debt) => debt.id === debtId)?.interestRate ?? null;
    const payment = await saveDebtPayment(debtId, amount, {
      cycleId,
      categoryId: paymentCategory?.id ?? null,
      occurredAt: new Date().toISOString(),
      interestRateAtPayment,
    }, paymentId);
    return payment.id;
  }, [budget.state, debts, derived.activeCycleId, saveDebtPayment]);

  const cycle = budget.state?.cycles.find((item) => item.id === derived.activeCycleId) ?? null;
  const split = useMemo(
    () => cycle ? { needsPct: cycle.needsPct, wantsPct: cycle.wantsPct, savingsPct: cycle.savingsPct } : null,
    [cycle],
  );

  const latestBudget = useRef(budget);
  useEffect(() => {
    latestBudget.current = budget;
  });
  /** Saves with the current budget. Undo can run long after the render that created it, when that render's copy is out of date. */
  const saveBudget = <T,>(save: (current: typeof budget) => Promise<T>) =>
    retryOnStateRevisionChange(() => save(latestBudget.current), 3, async () => {
      await latestBudget.current.reload();
      // Let the screen re-render, so the next try sees the reloaded budget.
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

  const actions: AIActionHandlers = {
    addExpenses: (rows) => saveBudget((current) => current.addTransactions(rows)),
    deleteExpense: async (id) => {
      // Undo may be tried again after some expenses were already deleted, so those count as done.
      await useBudgetStore.getState().refreshQueue();
      await ensureTransactionDeleted(id, useBudgetStore.getState().queue?.items ?? [], (expenseId) =>
        saveBudget((current) => current.deleteTransaction(expenseId)));
    },
    setCategoryLimit: (id, limit) => saveBudget((current) => current.updateCategoryLimit(id, limit)),
    createCategory: (category) => saveBudget((current) => current.addCategory(category)),
    deleteCategory: async (id) => {
      // Read now, not from this render: Undo may run after more expenses were added.
      if (useBudgetStore.getState().state?.transactions.some((tx) => tx.categoryId === id)) {
        throw new Error("This category already has expenses. You can delete it from Budget categories.");
      }
      await saveBudget((current) => current.deleteCategory(id));
    },
    setSplit: async (next) => {
      if (!cycle) throw new Error("Set up a budget first.");
      await saveBudget((current) =>
        current.updateCycleAllocation(cycle.id, next, { reallocationReason: "Changed with CediWise AI" }));
    },
    recordDebtPayment,
    voidDebtPayment: async (id) => {
      if (useDebtStore.getState().payments.find((payment) => payment.id === id)?.isPending) {
        throw new Error("This payment is still syncing. Try Undo again in a few seconds.");
      }
      await voidPayment(id);
    },
    createDebt: ({ id, name, totalAmount, interestRate }) =>
      addDebt({ id, name, totalAmount, remainingAmount: totalAmount, monthlyPayment: 0, interestRate }),
    deleteDebt,
    // Read now, not from this render: a save that just finished must be seen.
    hasRecord: ({ kind, id }) => {
      const saved = useBudgetStore.getState().state;
      const debtStore = useDebtStore.getState();
      const rows = { expense: saved?.transactions, category: saved?.categories, payment: debtStore.payments, debt: debtStore.debts }[kind];
      return rows?.some((row) => row.id === id) ?? false;
    },
  };

  const allowed = !!user && canAccessAIChat;

  const closeChat = useCallback(() => {
    router.back();
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        closeChat();
        return true;
      });
      return () => {
        sub.remove();
        useAIChatFabTransitionStore.getState().releaseFabMorphIfStale();
      };
    }, [closeChat]),
  );

  useEffect(() => {
    if (!allowed) router.back();
  }, [allowed, router]);

  if (!allowed) {
    return (
      <View className="flex-1 bg-[#020617] items-center justify-center">
        <ActivityIndicator color="#10b981" />
        <Text className="text-white/60 text-xs mt-2">Leaving…</Text>
      </View>
    );
  }

  return (
    <AIUnifiedChatPanel
      userId={user?.id}
      timezone={Localization.getCalendars()[0]?.timeZone ?? "Africa/Accra"}
      categories={derived.cycleCategories}
      split={split}
      contextType={context_type || "budget"}
      healthScore={
        ui.budgetHealthScore?.score != null
          ? { score: ui.budgetHealthScore.score }
          : null
      }
      actions={actions}
      // Debt props
      debts={debts}
      debtToIncomeRatio={debtInsights.debtToIncomeRatio ?? undefined}
      onClose={closeChat}
      initialMessage={initialMessage}
      initialDraft={draftMessage}
    />
  );
}
