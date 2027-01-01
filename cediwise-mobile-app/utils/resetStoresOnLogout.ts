import { useBudgetStore } from "@/stores/budgetStore";
import { useCashFlowStore } from "@/stores/cashFlowStore";
import { useDebtStore } from "@/stores/debtStore";
import { useAIAnalysisStore } from "@/stores/aiAnalysisStore";
import { useAIChatFabTransitionStore } from "@/stores/aiChatFabTransitionStore";
import { useAIChatShellStore } from "@/stores/aiChatShellStore";
import { useIncomePaymentsStore } from "@/stores/incomePaymentsStore";
import { useMoneyProjectsStore } from "@/stores/moneyProjectsStore";
import { usePersonalizationStore } from "@/stores/personalizationStore";
import { useProfileVitalsStore } from "@/stores/profileVitalsStore";
import { useProgressStore } from "@/stores/progressStore";
import { useRecurringExpensesStore } from "@/stores/recurringExpensesStore";
import { useVaultStore } from "@/stores/vaultStore";
import { useSMELedgerStore } from "@/stores/smeLedgerStore";
import { useSmsTrackingStore } from "@/stores/smsTrackingStore";
import { stopMoMoSmsListener } from "@/services/androidSmsListener";
import { stopAndClearNativeMoMoCapture } from "@/services/androidMoMoQueue";
import { resetHydratedThisSession } from "@/utils/budgetHydrateSession";
import { suspendOnboardingRemotePersist } from "@/utils/onboardingState";
import { cancelTourPersistence } from "@/utils/tourSessionGuard";

/**
 * Clears in-memory Zustand state after auth storage is wiped (logout).
 * Keeps prior user data from persisting until hooks re-run.
 */
export async function resetStoresOnLogout(): Promise<void> {
  useVaultStore.getState().resetForLogout();
  stopMoMoSmsListener();
  await stopAndClearNativeMoMoCapture();
  suspendOnboardingRemotePersist();
  cancelTourPersistence();
  resetHydratedThisSession();
  useAIAnalysisStore.getState().clear();
  useAIChatShellStore.getState().resetForLogout();
  useAIChatFabTransitionStore.getState().reset();
  await useSmsTrackingStore.getState().resetForUser(null);
  await Promise.all([
    useCashFlowStore.getState().resetForLogout(),
    usePersonalizationStore.getState().initForUser(null),
    useProfileVitalsStore.getState().initForUser(null),
    useProgressStore.getState().initForUser(null),
    useMoneyProjectsStore.getState().init(null),
    useIncomePaymentsStore.getState().init(null),
    useSMELedgerStore.getState().initForUser(null),
    useBudgetStore.getState().initForUser(null),
    useRecurringExpensesStore.getState().initForUser(null),
    useDebtStore.getState().initForUser(null),
  ]);
}
