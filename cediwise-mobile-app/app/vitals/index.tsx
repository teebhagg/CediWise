import { BackButton } from "@/components/BackButton";
import { retryOnStateRevisionChange } from "@/utils/budgetMutationBase";

/** Budget writes in this save re-read the persisted state on a stale revision, then retry. */
const retryBudgetWrite = <T,>(run: () => Promise<T>) =>
  retryOnStateRevisionChange(run, 3, () => useBudgetStore.getState().reload());
import { DEFAULT_STANDARD_HEIGHT, StandardHeader } from "@/components/CediWiseHeader";
import { BUDGET_TEMPLATES } from "@/components/features/vitals/budgetTemplates";
import {
  StepIncome,
  StepPreview,
  StepStyle,
} from "@/components/features/vitals/Steps";
import { StepPlans } from "@/components/features/vitals/StepPlans";
import { resolveBudgetSplit } from "@/components/features/vitals/resolveBudgetSplit";
import { draftForPlan, draftToPay, incomeErrors, isContract, isVariablePay, startDayFor } from "@/components/features/vitals/pay";
import { collectFixedEditAllocationAmounts, findAllocationOverflow } from "@/components/features/vitals/adjustBudgetSplit";
import { planEditedCategoryLimits, resolveEditCycleSplit } from "@/components/features/vitals/editBudgetHelpers";
import {
  SetupSavingScreen,
  type SetupSavingStage,
} from "@/components/features/vitals/SetupSavingScreen";
import type { BudgetPreview, Draft, StepErrors } from "@/components/features/vitals/types";
import {
  computeIntelligentStrategy,
  getMonthlyBudgetIncome,
  getNetPreview,
  recurringStoreToWizardLines,
  toMoney,
  toMonthlySalary,
  vitalsToInitialDraft,
} from "@/components/features/vitals/utils";
import { KeyboardAwareScrollView } from "@/components/KeyboardAwareScrollView";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useAISuggestions } from "@/hooks/useAISuggestions";
import { useAuth } from "@/hooks/useAuth";
import { useBudget } from "@/hooks/useBudget";
import { useTaxConfig } from "@/hooks/useTaxConfig";
import { usePersonalizationStore } from "@/stores/personalizationStore";
import { useBudgetStore } from "@/stores/budgetStore";
import { useProfileVitalsStore } from "@/stores/profileVitalsStore";
import { useRecurringExpensesStore } from "@/stores/recurringExpensesStore";
import { usePendingAISelections } from "@/utils/aiSelections";
import { analytics } from "@/utils/analytics";
import { enqueueMutation, loadBudgetQueue, pauseBudgetEmits } from "@/utils/budgetStorage";
import { trySyncProfileWithRetries } from "@/utils/budgetSync";
import { isOnline } from "@/utils/connectivity";
import { findPrimaryIncomeSource } from "@/utils/incomeSourceHelpers";
import { getMonthlyNetIncome } from "@/utils/incomeCalculations";
import { filterEffectiveRecurringExpenses, toMonthlyEquivalentAmount } from "@/utils/recurringHelpers";
import { log } from "@/utils/logger";
import { useIncomePaymentsStore } from "@/stores/incomePaymentsStore";
import { useMobileFeatureFlag } from "@/hooks/useMobileFeatureFlag";
import { isCycleEnded } from "@/utils/budgetCycleRollover";
import { parseAmount } from "@/utils/moneyProjects/rentAdvance";
import { toLocalDateYmd } from "@/utils/recurringHelpers";
import { uuidv4 } from "@/utils/uuid";
import moment from "moment";
import {
  clearVitalsDraftCache,
  readVitalsDraftCache,
  writePersonalizationStatusCache,
  writeVitalsDraftCache,
} from "@/utils/profileVitals";
import {
  retryPendingVitalsSkipSync,
  setAccountVitalsSkipped,
} from "@/utils/onboardingState";
import {
  readPendingPersonalizationSetup,
  type PendingPersonalizationSetup,
  retryPendingPersonalizationSetup,
  writePendingPersonalizationSetup,
} from "@/utils/personalizationSetupSync";
import { markPostVitalsHomeFirstOnboarding } from "@/utils/tourSessionGuard";
import { readTourSeen } from "@/utils/tourStorage";
import * as Haptics from "expo-haptics";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, Text, View, useWindowDimensions } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import Animated, {
  Easing,
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { Card } from "@/components/Card";
import { WHATS_NEW_ENTRIES } from "@/constants/featureGuides";
import { markFeatureGuidesSeen } from "@/utils/featureGuideState";
import { markMomoImportIntroPending } from "@/utils/momoImportIntro";

const AnimatedView = Animated.createAnimatedComponent(View);

/** Default budget preview used when income is not yet entered. */
const DEFAULT_PREVIEW: BudgetPreview = {
  needsPct: 0.5,
  wantsPct: 0.3,
  savingsPct: 0.2,
  netIncome: 0,
  strategy: "balanced",
};
const EMPTY_INCOME_SOURCES: import("@/types/budget").IncomeSource[] = [];

function makeDefaultDraft(): Draft {
  return {
    step: 0,
    stableSalary: "",
    autoTax: true,
    paydayDay: 25,
    incomeFrequency: "monthly",
    lifeStage: null,
    spendingStyle: null,
    financialPriority: null,
    interests: [],
    priorityExpenses: [],
    selectedTemplate: "smart",
    recurringExpenses: [],
    goalType: null,
    goalAmount: "",
    goalTimeline: "",
    aiSuggestionsApplied: false,
    aiCategories: [],
    aiBudgetSplit: null,
    customBudgetSplit: null,
  };
}

export default function VitalsWizard() {
  const keyboardAccessoryId = "cediwise_vitals_done";
  const params = useLocalSearchParams<{ mode?: string }>();
  const editMode = params?.mode === "edit";

  const { width } = useWindowDimensions();
  const { user, isLoading: authLoading } = useAuth();
  const taxConfig = useTaxConfig();
  const budget = useBudget(user?.id);

  const noUser = !authLoading && !user?.id;

  const totalSteps = 4;
  const vitals = useProfileVitalsStore((s) => s.vitals);
  const profileStoreUserId = useProfileVitalsStore((s) => s.userId);
  const budgetStateForPreview = useBudgetStore((s) => s.state);
  const budgetStoreUserId = useBudgetStore((s) => s.userId);
  const currentIncomeSourcesForPreview = budgetStateForPreview?.incomeSources ?? EMPTY_INCOME_SOURCES;

  const [draft, setDraft] = useState<Draft>(() => {
    if (editMode) {
      const storedProfile = useProfileVitalsStore.getState();
      const storedVitals = storedProfile.userId === user?.id ? storedProfile.vitals : null;
      if (storedVitals) {
        // Recurring lines hydrate after loadRecurringExpenses finishes (see effects below).
        return vitalsToInitialDraft(storedVitals);
      }
    }
    return makeDefaultDraft();
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftHydratedUserId, setDraftHydratedUserId] = useState<string | null>(null);
  const [editDraftUserId, setEditDraftUserId] = useState<string | null>(null);
  const draftHydrated = editMode
    ? (!!user?.id && editDraftUserId === user.id && profileStoreUserId === user.id)
    : (!authLoading && (!user?.id || draftHydratedUserId === user.id));

  // Saved contract answers keep the questions open, even if the switch is turned off later.
  const { enabled: payChoiceEnabled } = useMobileFeatureFlag("variable_income_v1", user?.id);
  const showPayQuestions = payChoiceEnabled || isContract(draft);
  const savesPay = showPayQuestions || vitals?.pay?.work_type === "contract";
  const variablePay = isVariablePay(draft);
  const activeCycle = budget.activeCycle;
  // A budget month keeps the pay type it started with. A new pay type starts with the next month.
  const switchingPay = !!activeCycle &&
    (activeCycle.incomeMode === "variable") !== variablePay &&
    (editMode || !isCycleEnded(activeCycle.endDate));
  const askMoneyNow = !editMode && !switchingPay;
  const keepsMonth = switchingPay || editMode ||
    (activeCycle?.incomeMode === "variable" && !isCycleEnded(activeCycle.endDate));
  const startDay = activeCycle && keepsMonth
    ? activeCycle.paydayDay
    : startDayFor(toLocalDateYmd(new Date()));
  /** The answers as the budget sums should see them. `draft` stays what the person entered. */
  const plan = useMemo(() => draftForPlan(draft, startDay), [draft, startDay]);

  const ai = useAISuggestions();
  const {
    current: pendingAiSelections,
    updateCurrent,
    updateRawSuggestions,
    updatePriorityExpenses,
  } = usePendingAISelections();

  const backBtnVisible = useSharedValue(editMode ? 1 : 0);
  const editRecurringHydratedRef = useRef(false);
  const editHydratedUserIdRef = useRef<string | null>(null);
  const savedBudgetKeyRef = useRef<string | null>(null);
  // Used when the pay answers were filled in from the profile. Stays the same if saving is tried again.
  const openingPaymentIdRef = useRef(uuidv4());
  const scrollViewRef = useRef<any>(null);
  const [showValidationHint, setShowValidationHint] = useState(false);
  const [editAllocationTouched, setEditAllocationTouched] = useState(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!editMode || authLoading || !user?.id) return;
    if (editHydratedUserIdRef.current === user.id) return;
    const profile = useProfileVitalsStore.getState();
    if (profile.userId !== user.id) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setEditAllocationTouched(false);
      setDraft(profile.vitals ? vitalsToInitialDraft(profile.vitals) : makeDefaultDraft());
      editRecurringHydratedRef.current = false;
      editHydratedUserIdRef.current = user.id;
      setEditDraftUserId(user.id);
    });
    return () => { active = false; };
  }, [authLoading, editMode, user?.id, vitals]);

  useEffect(() => {
    if (editMode) {
      return;
    }
    if (authLoading) return;
    if (!user?.id) return;

    let active = true;
    const userId = user.id;
    void readVitalsDraftCache(userId).then((savedDraft) => {
      if (!active) return;
      setDraft(savedDraft ?? makeDefaultDraft());
      setDraftHydratedUserId(userId);
    });
    return () => {
      active = false;
    };
  }, [authLoading, editMode, user?.id]);

  useEffect(() => {
    if (editMode || authLoading || !user?.id || !draftHydrated) return;
    const userId = user.id;
    const timer = setTimeout(() => {
      void writeVitalsDraftCache(userId, draft).catch((saveError) => {
        log.warn("Unable to save the local vitals setup draft:", saveError);
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [authLoading, draft, draftHydrated, editMode, user?.id]);

  // Skip link is now in the top nav bar, so the bottom bar only holds the button row.
  const bottomBarHeight = 16 + 52 + Math.max(16, insets.bottom);

  const progress = useSharedValue(0);
  const [savingStage, setSavingStage] = useState<SetupSavingStage>("income");
  const barFullRef = useRef<(() => void) | null>(null);
  const handleBarFull = useCallback(() => barFullRef.current?.(), []);

  /** Resolves after the bar is full and has been seen, so navigation never cuts it off. */
  const completeSetupProgress = useCallback(async () => {
    await new Promise<void>((resolve) => {
      // Fallback so a missed animation callback can never strand the user here.
      const fallback = setTimeout(resolve, 2000);
      barFullRef.current = () => {
        clearTimeout(fallback);
        resolve();
      };
      setSavingStage("done");
    });
    await new Promise((resolve) => setTimeout(resolve, 350));
  }, []);

  const recurringLoading = useRecurringExpensesStore((s) => s.isLoading);

  useEffect(() => {
    editRecurringHydratedRef.current = false;
  }, [user]);

  useEffect(() => {
    if (!editMode || !user?.id) return;
    void useRecurringExpensesStore.getState().loadRecurringExpenses();
  }, [editMode, user?.id]);

  // Cold-start fallback: hydrate draft when vitals / recurring load (salary still empty).
  useEffect(() => {
    if (!editMode || !user?.id || useProfileVitalsStore.getState().userId !== user.id || !vitals || recurringLoading) return;
    if (toMoney(draft.stableSalary) > 0 || draft.workType === "contract") return;
    setDraft(
      vitalsToInitialDraft(vitals, {
        recurringFromStore: useRecurringExpensesStore.getState().recurringExpenses,
      }),
    );
    editRecurringHydratedRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMode, user?.id, vitals, recurringLoading]);

  // After recurring store finishes loading, merge wizard recurring lines (edit mode only).
  useEffect(() => {
    if (!editMode || !vitals || recurringLoading) return;
    if (editRecurringHydratedRef.current) return;
    const lines = recurringStoreToWizardLines(
      useRecurringExpensesStore.getState().recurringExpenses,
    );
    setDraft((prev) => ({ ...prev, recurringExpenses: lines }));
    editRecurringHydratedRef.current = true;
  }, [editMode, vitals, recurringLoading]);

  useEffect(() => {
    progress.value = withTiming((draft.step + 1) / totalSteps, {
      duration: 260,
      easing: Easing.out(Easing.cubic),
    });
  }, [draft.step, progress]);

  const progressStyle = useAnimatedStyle(() => ({
    width: Math.max(0, Math.min(1, progress.value)) * width,
  }));
  // Per-step errors: only Screen 0 has required fields
  const stepErrors: StepErrors = useMemo(() => {
    return draft.step === 0 ? incomeErrors(draft, askMoneyNow) : {};
  }, [draft, askMoneyNow]);

  // Global finish errors (income + payday always required)
  const allStepsErrors: StepErrors = useMemo(() => incomeErrors(draft, askMoneyNow), [draft, askMoneyNow]);

  const canContinue = Object.keys(stepErrors).length === 0;

  const netPreview = useMemo(
    () => getNetPreview(plan.stableSalary, plan.incomeFrequency, taxConfig),
    [plan.stableSalary, plan.incomeFrequency, taxConfig],
  );

  /** Computed budget preview — recomputes live as inputs or template selection change. */
  const budgetPreview = useMemo((): BudgetPreview => {
    const rawSalary = toMoney(plan.stableSalary);
    if (rawSalary <= 0) return DEFAULT_PREVIEW;
    const stableSalary = toMonthlySalary(rawSalary, plan.incomeFrequency);
    // Only "needs"-bucket expenses count as fixed costs in the strategy engine
    const needsTotal = draft.recurringExpenses
      .filter((e) => e.bucket === "needs")
      .reduce((sum, e) => sum + toMonthlyEquivalentAmount(toMoney(e.amount), e.frequency ?? "monthly"), 0);
    // Saved salary rows are kept, but pay that varies does not count them.
    const scopedIncomeSources = budgetStoreUserId === user?.id && !variablePay ? currentIncomeSourcesForPreview : EMPTY_INCOME_SOURCES;
    const existingPrimary = findPrimaryIncomeSource(scopedIncomeSources);
    const previewIncomeSources = [
      ...scopedIncomeSources.filter((source) => source.id !== existingPrimary?.id),
      {
        id: existingPrimary?.id ?? "onboarding-preview-primary",
        userId: user?.id ?? "",
        name: existingPrimary?.name ?? "Primary income",
        type: "primary" as const,
        amount: stableSalary,
        applyDeductions: plan.autoTax,
        createdAt: existingPrimary?.createdAt ?? "",
        updatedAt: existingPrimary?.updatedAt ?? "",
      },
    ];
    const result = computeIntelligentStrategy({
      stableSalary,
      autoTax: plan.autoTax,
      sideIncome: getMonthlyNetIncome(previewIncomeSources, taxConfig) -
        (plan.autoTax ? getNetPreview(plan.stableSalary, plan.incomeFrequency, taxConfig)?.netTakeHome ?? stableSalary : stableSalary),
      rent: 0,
      titheRemittance: 0,
      debtObligations: 0,
      utilitiesTotal: needsTotal,
      lifeStage: draft.lifeStage,
      dependentsCount: 0,
      incomeFrequency: plan.incomeFrequency,
      spendingStyle: draft.spendingStyle,
      financialPriority: draft.financialPriority,
      taxConfig,
    });

    const tmpl = BUDGET_TEMPLATES[draft.selectedTemplate];
    const selectedSplit = resolveBudgetSplit(draft.aiBudgetSplit, tmpl, result, draft.customBudgetSplit ?? null);
    const displayedSplit = editMode && budget.activeCycle && !editAllocationTouched
      ? budget.activeCycle
      : selectedSplit;
    return {
      ...displayedSplit,
      netIncome: result.netIncome,
      strategy: draft.customBudgetSplit || (editMode && budget.activeCycle && !editAllocationTouched)
        ? "custom"
        : tmpl.needsPct !== null ? tmpl.strategyKey : result.strategy,
    };
  }, [
    plan.stableSalary,
    plan.incomeFrequency,
    plan.autoTax,
    draft.lifeStage,
    draft.spendingStyle,
    draft.financialPriority,
    draft.recurringExpenses,
    draft.selectedTemplate,
    draft.aiBudgetSplit,
    draft.customBudgetSplit,
    draft.aiCategories,
    budget.activeCycle,
    editMode,
    editAllocationTouched,
    taxConfig,
    user?.id,
    currentIncomeSourcesForPreview,
    budgetStoreUserId,
    variablePay,
  ]);

  const updateDraft = useCallback((patch: Partial<Draft>) => {
    if (editMode && (
      "selectedTemplate" in patch ||
      "aiBudgetSplit" in patch ||
      "customBudgetSplit" in patch
    )) {
      setEditAllocationTouched(true);
    }
    setDraft((prev) => ({ ...prev, ...patch }));
  }, [editMode]);

  useFocusEffect(
    useCallback(() => {
      if (pendingAiSelections) {
        const selections = pendingAiSelections;
        if (editMode) setEditAllocationTouched(true);
        updateCurrent(null);

        const newRecurring =
          selections.recurringExpenses.length > 0 ? selections.recurringExpenses : null;

        const firstGoal = selections.goals[0];

        setDraft((prev) => ({
          ...prev,
          aiSuggestionsApplied: true,
          selectedTemplate: selections.templateKey || "smart",
          aiCategories: selections.categories,
          aiBudgetSplit: selections.budgetSplit ?? null,
          customBudgetSplit: null,
          recurringExpenses: newRecurring ?? prev.recurringExpenses,
          goalType: firstGoal ? firstGoal.type : prev.goalType,
          goalAmount: firstGoal ? firstGoal.goalAmount : prev.goalAmount,
          goalTimeline: firstGoal ? firstGoal.goalTimeline : prev.goalTimeline,
        }));

        const nextStep = 2;
        updateDraft({ step: nextStep });
      }
    }, [
      updateDraft,
      pendingAiSelections,
      updateCurrent,
      editMode,
    ])
  );

  const handleGetSuggestions = useCallback(async () => {
    Keyboard.dismiss();
    setError(null);
    setShowValidationHint(false);

    if (!canContinue) {
      setShowValidationHint(true);
      scrollViewRef.current?.scrollTo({ y: 120, animated: true });
      try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); } catch { }
      return;
    }

    try {
      const monthlyBudgetIncome = getMonthlyBudgetIncome(
        plan.stableSalary,
        plan.incomeFrequency,
        plan.autoTax,
        taxConfig,
      );

      const results = await ai.fetchSuggestions({
        salary: plan.stableSalary,
        autoTax: plan.autoTax,
        incomeFrequency: plan.incomeFrequency,
        lifeStage: draft.lifeStage,
        spendingStyle: draft.spendingStyle,
        financialPriority: draft.financialPriority,
        interests: draft.interests,
        priorityExpenses: draft.priorityExpenses,
        existingRecurring: draft.recurringExpenses.map((r) => r.name),
        country: "GH",
        monthlyBudgetIncome,
      });

      if (results) {
        updateRawSuggestions(results);
        updatePriorityExpenses(draft.priorityExpenses);
        const monthlyIncomeStr = monthlyBudgetIncome.toString();

        router.push({
          pathname: "/vitals/ai-suggestions",
          params: { monthlyIncomeStr },
        });
      } else {
        setError("No suggestions available. Please try again or continue manually.");
      }
    } catch (e) {
      log.error("Error fetching AI suggestions", e);
      const code = e instanceof Error ? e.message : "";
      setError(
        code === "ai_consent_required"
          ? "AI assistance is off. Turn it on in Profile → AI and memory, then try again."
          : code === "ai_monthly_cost_limit_reached"
            ? "You've used this month's AI allowance. It starts again on the 1st. Until then, continue and set your budget yourself."
            : "We couldn't suggest a budget right now. Tap Suggest budget to try again, or continue and set it yourself.",
      );
    }
  }, [ai, canContinue, draft, plan, taxConfig, updatePriorityExpenses, updateRawSuggestions]);

  useEffect(() => {
    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
  }, [draft.step]);

  // The message sits at the top, so bring it into view for someone who has scrolled down.
  useEffect(() => {
    if (error) scrollViewRef.current?.scrollTo({ y: 0, animated: true });
  }, [error]);

  useEffect(() => {
    const showBack = editMode || draft.step > 0;
    backBtnVisible.value = withTiming(showBack ? 1 : 0, {
      duration: 250,
      easing: Easing.out(Easing.cubic),
    });
  }, [draft.step, editMode, backBtnVisible]);

  const backBtnStyle = useAnimatedStyle(() => ({
    opacity: backBtnVisible.value,
    transform: [
      { translateX: interpolate(backBtnVisible.value, [0, 1], [-8, 0]) },
    ],
  }));

  const toggleInterest = useCallback((interest: string) => {
    setDraft((prev) => {
      const selected = prev.interests.includes(interest);
      return {
        ...prev,
        interests: selected
          ? prev.interests.filter((x) => x !== interest)
          : [...prev.interests, interest],
      };
    });
  }, []);

  const exitWizard = useCallback(async () => {
    if (user?.id) {
      try {
        await setAccountVitalsSkipped(user.id, true);
        await writePersonalizationStatusCache(user.id, false, {
          skippedVitals: true,
          serverSetupCompleted: false,
          required: true,
        });
        await clearVitalsDraftCache(user.id);
      } catch (clearError) {
        setError("Couldn't save your skip choice on this device. Try again.");
        log.warn("Unable to save or clear the local vitals setup:", clearError);
        return;
      }
    }
    router.dismissTo("/(tabs)/(home)");
  }, [user]);

  const goNext = useCallback(async () => {
    Keyboard.dismiss();
    setError(null);
    setShowValidationHint(false);
    if (!canContinue) {
      setShowValidationHint(true);
      scrollViewRef.current?.scrollTo({ y: 120, animated: true });
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } catch {
        // ignore
      }
      return;
    }
    const nextStep = Math.min(totalSteps - 1, draft.step + 1);
    updateDraft({ step: nextStep });
  }, [canContinue, draft.step, totalSteps, updateDraft]);

  const goBack = useCallback(() => {
    Keyboard.dismiss();
    setError(null);
    setShowValidationHint(false);
    if (draft.step === 0) {
      if (editMode) {
        router.back();
      } else {
        exitWizard();
      }
      return;
    }
    const nextStep = Math.max(0, draft.step - 1);
    updateDraft({ step: nextStep });
  }, [draft.step, editMode, exitWizard, updateDraft]);

  const doFinish = useCallback(
    async () => {
      Keyboard.dismiss();
      if (!user?.id) return;
      if (editMode && (editDraftUserId !== user.id || useProfileVitalsStore.getState().userId !== user.id)) {
        setError("Your account changed while editing. Reopen this screen to load the correct profile.");
        return;
      }
      let existingPendingSetup = await readPendingPersonalizationSetup(user.id);
      if (existingPendingSetup?.profileReady) {
        const retry = await retryPendingPersonalizationSetup(user.id);
        if (retry.ok) {
          existingPendingSetup = null;
          usePersonalizationStore.getState().applyOptimisticSetupCompleted(user.id);
        }
      }
      // Read before saving anything: setup may be marked complete part-way through.
      const isFirstSetup =
        !editMode &&
        (!usePersonalizationStore.getState().setupCompleted || !!existingPendingSetup);
      if (Object.keys(allStepsErrors).length > 0) {
        setShowValidationHint(true);
        scrollViewRef.current?.scrollTo({ y: 120, animated: true });
        try {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        } catch {
          // ignore
        }
        return;
      }

      setError(null);
      setSavingStage("income");
      setLoading(true);
      let saved = false;
      const requiredMutationIds: string[] = [];
      let setupMarker: PendingPersonalizationSetup | null = null;
      // Store updates still apply; only the full reload after each write is held.
      const resumeBudgetEmits = pauseBudgetEmits(user.id);

      try {
        if (isFirstSetup) {
          const queuedBefore = await loadBudgetQueue(user.id);
          setupMarker = existingPendingSetup ?? {
            version: 1,
            userId: user.id,
            requiredMutationIds: [],
            completionMutationId: `vitals-setup-complete:${user.id}`,
            createdAt: new Date().toISOString(),
            profileReady: false,
          };
          setupMarker = {
            ...setupMarker,
            requiredMutationIds: [...new Set([
              ...setupMarker.requiredMutationIds,
              ...queuedBefore.items.map((item) => item.id),
            ])],
          };
          await writePendingPersonalizationSetup(setupMarker);
        }
        const trackRequiredMutationIds = async (ids: string[]) => {
          if (!setupMarker) return;
          requiredMutationIds.push(...ids);
          const queued = await loadBudgetQueue(user.id);
          setupMarker = {
            ...setupMarker,
            requiredMutationIds: [...new Set([
              ...setupMarker.requiredMutationIds,
              ...ids,
              ...queued.items.map((item) => item.id),
            ])],
          };
          await writePendingPersonalizationSetup(setupMarker);
        };
        if (!editMode) await writeVitalsDraftCache(user.id, draft);
        const rawSalary = toMoney(plan.stableSalary);
        const stableSalary = toMonthlySalary(rawSalary, plan.incomeFrequency);

        // "needs" bucket → fixed costs that influence the strategy engine (match budgetPreview)
        const rent = 0;
        const utilitiesTotal = draft.recurringExpenses
          .filter((e) => e.bucket === "needs")
          .reduce((sum, e) => sum + toMonthlyEquivalentAmount(toMoney(e.amount), e.frequency ?? "monthly"), 0);
        const primaryGoal = draft.goalType ?? null;

        const ensureCurrentSetupAccount = () => {
          if (
            useBudgetStore.getState().userId !== user.id ||
            useRecurringExpensesStore.getState().userId !== user.id ||
            usePersonalizationStore.getState().userId !== user.id
          ) {
            throw new Error("Your account changed during setup. Reopen setup to continue safely.");
          }
        };
        ensureCurrentSetupAccount();

        const currentIncomeSources = variablePay ? [] : useBudgetStore.getState().state?.incomeSources ?? [];
        const existingPrimary = findPrimaryIncomeSource(currentIncomeSources);
        const previewIncomeSources = [
          ...currentIncomeSources.filter((source) => source.id !== existingPrimary?.id),
          {
            id: existingPrimary?.id ?? "onboarding-preview-primary",
            userId: user.id,
            name: existingPrimary?.name ?? "Primary income",
            type: "primary" as const,
            amount: stableSalary,
            applyDeductions: plan.autoTax,
            createdAt: existingPrimary?.createdAt ?? "",
            updatedAt: existingPrimary?.updatedAt ?? "",
          },
        ];
        const netPrimary = plan.autoTax
          ? getNetPreview(plan.stableSalary, plan.incomeFrequency, taxConfig)?.netTakeHome ?? stableSalary
          : stableSalary;
        const sideIncome = getMonthlyNetIncome(previewIncomeSources, taxConfig) - netPrimary;
        const computed = computeIntelligentStrategy({
          stableSalary,
          autoTax: plan.autoTax,
          sideIncome,
          rent,
          titheRemittance: 0,
          debtObligations: 0,
          utilitiesTotal,
          lifeStage: draft.lifeStage,
          dependentsCount: 0,
          incomeFrequency: plan.incomeFrequency,
          spendingStyle: draft.spendingStyle,
          financialPriority: draft.financialPriority,
          taxConfig,
        });

        const tmpl = BUDGET_TEMPLATES[draft.selectedTemplate];
        const {
          needsPct: finalNeedsPct,
          wantsPct: finalWantsPct,
          savingsPct: finalSavingsPct,
        } = resolveEditCycleSplit(
          resolveBudgetSplit(draft.aiBudgetSplit, tmpl, computed, draft.customBudgetSplit ?? null),
          budget.activeCycle ?? { needsPct: 0, wantsPct: 0, savingsPct: 0 },
          !editMode || editAllocationTouched || !budget.activeCycle,
        );
        const finalStrategy = editMode && !editAllocationTouched
          ? vitals?.strategy ?? computed.strategy
          : tmpl.strategyForDb ?? computed.strategy;

        const fixedAmountsByCategory: Record<string, number> = {};
        const customCategories: {
          name: string;
          bucket: "needs" | "wants" | "savings";
          limitAmount: number;
        }[] = [];
        for (const cat of draft.aiCategories) {
          const name = cat.name.trim();
          const isOthers =
            cat.bucket === "wants" && name.toLowerCase() === "others";
          if (!name || (cat.limit <= 0 && !isOthers)) continue;
          if (cat.limit > 0) {
            fixedAmountsByCategory[name] = cat.limit;
          }
          customCategories.push({
            name,
            bucket: cat.bucket,
            limitAmount: isOthers ? 0 : cat.limit,
          });
        }

        const existingRecurring = useRecurringExpensesStore.getState();
        const activeCategories = (budget.state?.categories ?? []).filter(
          (category) => category.cycleId === budget.activeCycle?.id && !category.isArchived,
        );
        const recurringFixedAmounts = existingRecurring.userId === user.id
          ? filterEffectiveRecurringExpenses(existingRecurring.recurringExpenses, new Date())
              .filter((expense) => expense.autoAllocate)
              .map((expense) => {
                const draftLine = draft.recurringExpenses.find((line) => line.id === expense.id);
                const name = draftLine?.name.trim() || expense.name;
                const bucket = draftLine?.bucket ?? expense.bucket;
                const changedCategory = name !== expense.name || bucket !== expense.bucket;
                return {
                  name,
                  bucket,
                  categoryId: changedCategory ? null : draftLine?.categoryId ?? expense.categoryId,
                  monthlyAmount: toMonthlyEquivalentAmount(
                    draftLine ? toMoney(draftLine.amount) : expense.amount,
                    draftLine?.frequency ?? expense.frequency,
                  ),
                };
              })
          : [];
        const fixedAllocationAmounts = editMode
          ? collectFixedEditAllocationAmounts(
              draft.aiCategories,
              activeCategories,
              recurringFixedAmounts,
            )
          : [
              ...draft.aiCategories.map((cat) => ({ bucket: cat.bucket, amount: cat.limit })),
              ...(existingRecurring.userId === user.id
                ? filterEffectiveRecurringExpenses(existingRecurring.recurringExpenses, new Date())
                    .filter((expense) => expense.autoAllocate)
                    .map((expense) => ({
                      bucket: expense.bucket,
                      amount: toMonthlyEquivalentAmount(expense.amount, expense.frequency),
                    }))
                : []),
            ];
        const allocationError = findAllocationOverflow(computed.netIncome, {
          needsPct: finalNeedsPct,
          wantsPct: finalWantsPct,
          savingsPct: finalSavingsPct,
        }, fixedAllocationAmounts);
        // The limits in use belong to the current month's income, so a later switch is not checked against them.
        if (allocationError && !switchingPay) {
          setError(allocationError);
          setLoading(false);
          return;
        }

        // Create the budget before marking setup complete, so a failure leaves the
        // user on this screen. A retry with unchanged answers skips what already saved.
        const budgetKey = JSON.stringify({ ...draft, step: 0 });
        if (savedBudgetKeyRef.current !== budgetKey) {
          const existingPrimaryIncome = findPrimaryIncomeSource(
            useBudgetStore.getState().state?.incomeSources ??
              budget.state?.incomeSources,
          );
          if (variablePay) {
            // The monthly budget is not money received, so it is never saved as income.
          } else if (existingPrimaryIncome) {
            const result = await retryBudgetWrite(() => budget.updateIncomeSource(existingPrimaryIncome.id, {
              name: existingPrimaryIncome.name || "Primary income",
              type: "primary",
              amount: stableSalary,
              applyDeductions: plan.autoTax,
            }));
            await trackRequiredMutationIds(result?.mutationIds ?? []);
          } else {
            const result = await retryBudgetWrite(() => budget.addIncomeSource({
              name: "Primary income",
              type: "primary",
              amount: stableSalary,
              applyDeductions: plan.autoTax,
            }));
            await trackRequiredMutationIds(result?.mutationIds ?? []);
          }

          setSavingStage("budget");
          ensureCurrentSetupAccount();
          if (switchingPay && activeCycle) {
            // This month stays as it is. Only the split carries into the next one.
            await retryBudgetWrite(() => budget.updateCycleAllocation(activeCycle.id, {
              needsPct: finalNeedsPct,
              wantsPct: finalWantsPct,
              savingsPct: finalSavingsPct,
            }));
          } else if (editMode && budget.activeCycle) {
            // Editing vitals must not reseed categories: setupBudget archives active
            // categories missing from its minimal seed, including user-created ones.
            if (variablePay) {
              await retryBudgetWrite(() => budget.updateVariableMonth(budget.activeCycle!.id, { incomeTarget: stableSalary }));
            } else {
              await retryBudgetWrite(() => budget.updateCycleDay(plan.paydayDay));
            }
            ensureCurrentSetupAccount();
            await retryBudgetWrite(() => budget.updateCycleAllocation(budget.activeCycle!.id, {
              needsPct: finalNeedsPct,
              wantsPct: finalWantsPct,
              savingsPct: finalSavingsPct,
            }));
            const categoryChanges = planEditedCategoryLimits(
              draft.aiCategories,
              activeCategories,
            );
            for (const change of categoryChanges) {
              ensureCurrentSetupAccount();
              if (change.kind === "update") {
                await retryBudgetWrite(() => budget.updateCategoryLimit(change.id, change.limit));
              } else {
                await retryBudgetWrite(() => budget.addCategory({
                  name: change.name,
                  bucket: change.bucket,
                  limitAmount: change.limit,
                }));
              }
            }
          } else {
            const setupResult = await retryBudgetWrite(() => budget.setupBudget({
              paydayDay: plan.paydayDay,
              needsPct: finalNeedsPct,
              wantsPct: finalWantsPct,
              savingsPct: finalSavingsPct,
              interests: draft.interests,
              seedMode: "minimal",
              fixedAmountsByCategory:
                Object.keys(fixedAmountsByCategory).length > 0
                  ? fixedAmountsByCategory
                  : undefined,
              customCategories:
                customCategories.length > 0 ? customCategories : undefined,
              lifeStage: draft.lifeStage ?? null,
              ...(savesPay ? { pay: draftToPay(draft) } : {}),
            }));
            await trackRequiredMutationIds(setupResult?.mutationIds ?? []);
            if (variablePay) {
              ensureCurrentSetupAccount();
              const payments = useIncomePaymentsStore.getState();
              if (payments.userId !== user.id) await payments.init(user.id);
              const id = draft.openingPaymentId ?? openingPaymentIdRef.current;
              const amountReceived = parseAmount(draft.moneyNow ?? "") ?? 0;
              const alreadySaved = useIncomePaymentsStore.getState().payments.some((payment) => payment.id === id);
              // Nothing to record for someone starting with no money, unless they are correcting an earlier try.
              if (amountReceived > 0 || alreadySaved) await payments.save({
                id,
                kind: "opening",
                receivedOn: toLocalDateYmd(new Date()),
                amountReceived,
                taxWithheld: null, payer: null, note: null,
                createdAt: new Date().toISOString(),
              });
            }
          }

          if (draft.recurringExpenses.length > 0) {
            setSavingStage("recurring");
            const snap = useRecurringExpensesStore.getState().recurringExpenses;
            const seen = new Set(
              snap.map(
                (e) =>
                  `${e.name.trim().toLowerCase()}:${e.bucket}:${e.frequency}:${e.amount}`,
              ),
            );
            for (const line of draft.recurringExpenses) {
              ensureCurrentSetupAccount();
              const amt = toMoney(line.amount);
              if (amt <= 0 || !line.name.trim()) continue;
              const bucket = line.bucket;
            const frequency = line.frequency ?? "monthly";
            const key = `${line.name.trim().toLowerCase()}:${bucket}:${frequency}:${amt}`;
            const existingById = line.id ? snap.find((expense) => expense.id === line.id) : undefined;
            if (existingById) {
              const changed = existingById.name !== line.name.trim() ||
                existingById.bucket !== bucket ||
                existingById.frequency !== frequency ||
                existingById.amount !== amt;
              if (changed) {
                await useRecurringExpensesStore.getState().updateRecurringExpense(existingById.id, {
                  name: line.name.trim(),
                  amount: amt,
                  frequency,
                  bucket,
                  ...(existingById.name !== line.name.trim() || existingById.bucket !== bucket
                    ? { categoryId: null }
                    : {}),
                });
              }
              continue;
            }
              if (seen.has(key)) continue;
              seen.add(key);
              const mutationId = await useRecurringExpensesStore.getState().addRecurringExpense({
                name: line.name.trim(),
                amount: amt,
              frequency,
                bucket,
                autoAllocate: false,
              }, user.id);
              await trackRequiredMutationIds([mutationId]);
            }
          }
          setSavingStage("balance");
          const recalculateMutationIds = await retryBudgetWrite(() => budget.recalculateBudget());
          await trackRequiredMutationIds(recalculateMutationIds);
          savedBudgetKeyRef.current = budgetKey;
        }

        setSavingStage("profile");
        const createdAt = new Date().toISOString();
        // A saved salary is kept for anyone who goes back to fixed pay.
        const savedPay = variablePay
          ? {
              stable_salary: vitals?.stable_salary ?? 0,
              auto_tax: vitals?.auto_tax ?? false,
              income_frequency: vitals?.income_frequency ?? ("monthly" as const),
            }
          : { stable_salary: stableSalary, auto_tax: plan.autoTax, income_frequency: draft.incomeFrequency };
        const savedPayday = switchingPay && activeCycle ? activeCycle.paydayDay : plan.paydayDay;

        const payload = {
          id: user.id,
          setup_completed: !isFirstSetup,
          payday_day: savedPayday,
          interests: draft.interests,
          ...savedPay,
          side_income: 0,
          rent,
          tithe_remittance: 0,
          debt_obligations: 0,
          utilities_mode: "general",
          utilities_total: utilitiesTotal,
          utilities_ecg: 0,
          utilities_water: 0,
          primary_goal: primaryGoal,
          strategy: finalStrategy,
          needs_pct: finalNeedsPct,
          wants_pct: finalWantsPct,
          savings_pct: finalSavingsPct,
          life_stage: draft.lifeStage ?? null,
          dependents_count: 0,
          spending_style: draft.spendingStyle ?? null,
          financial_priority: draft.financialPriority ?? null,
          profile_version: 1,
          ...(savesPay ? draftToPay(draft) : {}),
        };

        const queued = await enqueueMutation(user.id, {
          id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          userId: user.id,
          createdAt,
          kind: "upsert_profile",
          payload,
        });
        await trackRequiredMutationIds([queued.id]);

        const online = await isOnline();
        if (online && editMode) {
          const syncResult = await trySyncProfileWithRetries(user.id, queued);
          if (!syncResult.ok) {
            setError(
              "Couldn't save your profile. Check your connection and tap the button again.",
            );
            return;
          }
        }

        await writePersonalizationStatusCache(user.id, true, {
          serverSetupCompleted: !isFirstSetup,
          skippedVitals: false,
          required: true,
        });
        await useProfileVitalsStore.getState().saveLocalVitals(user.id, {
          setup_completed: true,
          payday_day: savedPayday,
          interests: draft.interests,
          ...savedPay,
          side_income: 0,
          rent,
          tithe_remittance: 0,
          debt_obligations: 0,
          utilities_mode: "general",
          utilities_total: utilitiesTotal,
          utilities_ecg: 0,
          utilities_water: 0,
          primary_goal: primaryGoal,
          strategy: finalStrategy,
          needs_pct: finalNeedsPct,
          wants_pct: finalWantsPct,
          savings_pct: finalSavingsPct,
          life_stage: draft.lifeStage ?? null,
          spending_style: draft.spendingStyle ?? null,
          financial_priority: draft.financialPriority ?? null,
          dependents_count: 0,
          profile_version: 1,
          ...(savesPay ? { pay: draftToPay(draft) } : {}),
        });

        if (isFirstSetup) {
          if (!setupMarker) throw new Error("Setup sync checkpoint could not be created.");
          setupMarker = { ...setupMarker, profileReady: true };
          await writePendingPersonalizationSetup(setupMarker);
          if (online) {
            const syncResult = await retryPendingPersonalizationSetup(user.id);
            if (!syncResult.ok) {
              log.info("Personalization setup remains pending remote sync.");
            }
          }
        }

        if (!editMode) {
          await markPostVitalsHomeFirstOnboarding(user.id);
        }
        // A first-time setup: nothing released so far is new to this account.
        // Saved before Home can read it.
        if (isFirstSetup) {
          await markFeatureGuidesSeen(user.id, WHATS_NEW_ENTRIES);
          await markMomoImportIntroPending(user.id);
        }
        await setAccountVitalsSkipped(user.id, false);
        await retryPendingVitalsSkipSync(user.id);
        ensureCurrentSetupAccount();
        if (!usePersonalizationStore.getState().applyOptimisticSetupCompleted(user.id)) {
          throw new Error("Your account changed during setup. Reopen setup to continue safely.");
        }

        try {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch {
          // ignore
        }

        resumeBudgetEmits();
        await completeSetupProgress();
        ensureCurrentSetupAccount();
        saved = true;
        if (editMode) {
          router.back();
        } else {
          router.dismissTo("/(tabs)/(home)?fromVitals=1");
        }

        // Everything is saved. These must not block or fail the setup.
        void usePersonalizationStore.getState().refresh();
        void useProfileVitalsStore.getState().refresh({ force: true });
        if (!editMode) void budget.syncNow();

        analytics.onboardingEssentialCompleted({ userId: user.id });
        void Promise.all([
          readTourSeen(user.id, "home"),
          readTourSeen(user.id, "budget"),
          readTourSeen(user.id, "learn"),
        ]).then(([seenHomeTour, seenBudgetTour, seenLearnTour]) => {
          analytics.vitalsCompleteAfterTour({
            userId: user.id,
            seenHomeTour,
            seenBudgetTour,
            seenLearnTour,
          });
        });
      } catch (e) {
        const offline = !(await isOnline());
        const message = offline
          ? "You are offline. Your profile changes are queued and will sync later."
          : e instanceof Error
            ? e.message
            : "Something went wrong";
        setError(message);
        try {
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        } catch {
          // ignore
        }
      } finally {
        resumeBudgetEmits();
        // On success keep the saving screen up while navigating away.
        if (!saved) setLoading(false);
      }
    },
    [activeCycle, allStepsErrors, budget, completeSetupProgress, draft, plan, savesPay, switchingPay, variablePay, user, editMode, editDraftUserId, taxConfig, vitals, editAllocationTouched],
  );

  const handleFinish = useCallback(() => doFinish(), [doFinish]);

  const currentStepNode = () => {
    if (draft.step === 0) {
      return (
        <StepIncome
          hasError={error != null}
          draft={draft}
          errors={stepErrors}
          keyboardAccessoryId={keyboardAccessoryId}
          netPreview={netPreview}
          showErrors={showValidationHint}
          updateDraft={updateDraft}
          showPayQuestions={showPayQuestions}
          askMoneyNow={askMoneyNow}
          startsOn={switchingPay && activeCycle ? moment(activeCycle.endDate).add(1, "day").format("D MMMM") : null}
        />
      );
    }
    if (draft.step === 1) {
      return (
        <StepStyle
          hasError={error != null}
          draft={draft}
          toggleInterest={toggleInterest}
          updateDraft={updateDraft}
        />
      );
    }
    if (draft.step === 2) {
      return (
        <StepPreview
          hasError={error != null}
          draft={plan}
          updateDraft={updateDraft}
          preview={budgetPreview}
        />
      );
    }
    return <StepPlans />;
  };

  // ─── Skip link text / action per step ──────────────────────────────────────
  // The last step has no skip: leaving there would discard everything entered.
  const isLastStep = draft.step === totalSteps - 1;
  // Short labels keep the native header title centred; the long form is for VoiceOver.
  const skipLabel = draft.step === 0 ? "I'll set this up later" : "Skip";

  const handleSkip = useCallback(() => {
    if (draft.step === 0) {
      exitWizard();
    } else {
      // Advance to preview screen without personalization
      goNext();
    }
  }, [draft.step, exitWizard, goNext]);

  // ─── No user ────────────────────────────────────────────────────────────────
  if (noUser) {
    return (
      <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#000000" }}>
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            alignItems: "center",
            padding: 24,
          }}>
          <Text
            style={{
              color: "#E2E8F0",
              fontFamily: "Figtree-Medium",
              fontSize: 18,
              textAlign: "center",
              marginBottom: 16,
            }}>
            Please sign in to set up your budget.
          </Text>
          <PrimaryButton onPress={() => router.replace("/auth")} style={{ minWidth: 200 }}>
            Sign in
          </PrimaryButton>
        </View>
      </SafeAreaView>
    );
  }

  if (!draftHydrated) {
    return (
      <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#000000" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: "#CBD5E1", fontFamily: "Figtree-Medium", fontSize: 16 }}>
            Loading your saved setup…
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // ─── Loading overlay ────────────────────────────────────────────────────────
  if (loading) {
    return <SetupSavingScreen stage={savingStage} onFull={handleBarFull} />;
  }

  // ─── Main wizard ─────────────────────────────────────────────────────────────
  return (
    <SafeAreaView edges={Platform.OS === "ios" ? ["top"] : []} style={{ flex: 1, backgroundColor: "#000000" }}>
      <StandardHeader
        title={editMode ? "Edit budget profile" : "Set up your budget"}
        leading={editMode ? <BackButton onPress={goBack} /> : undefined}
        centered
        centeredSideWidth={96}
        actions={isLastStep ? [] : [
          <Pressable
            key="skip"
            onPress={handleSkip}
            accessibilityRole="button"
            accessibilityLabel={skipLabel}
          >
            <Text style={{ color: "#64748B", fontFamily: "Figtree-Regular", fontSize: 13 }}>
              {skipLabel}
            </Text>
          </Pressable>,
        ]}
      />
      {/* Clears the transparent header. */}
      <View style={{ height: Platform.OS === "ios" ? DEFAULT_STANDARD_HEIGHT : insets.top + 64 }} />

      {/* Progress bar */}
      <View style={{ height: 3, backgroundColor: "rgba(16,185,129,0.18)" }}>
        <AnimatedView
          style={[
            {
              height: 3,
              backgroundColor: "rgba(16,185,129,0.95)",
              borderRadius: 10,
            },
            progressStyle,
          ]}
        />
      </View>

      <View style={{ flex: 1 }}>
        {/* Scrollable step content */}
        <KeyboardAwareScrollView
          ref={scrollViewRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: bottomBarHeight }}
          className="px-5 py-4">
          {error ? (
            <Card tone="danger" padding="sm" style={{ marginBottom: 12 }}>
              <Text style={{ color: "#FCA5A5", fontFamily: "Figtree-Regular", fontSize: 12 }}>
                {error}
              </Text>
            </Card>
          ) : null}

          <Animated.View key={draft.step} entering={FadeIn.duration(150)}>
            {currentStepNode()}
          </Animated.View>
        </KeyboardAwareScrollView>

        {/* Bottom action bar */}
        <View
          style={{
            flexShrink: 0,
            paddingHorizontal: 16,
            paddingTop: 16,
            paddingBottom: Math.max(16, insets.bottom),
            backgroundColor: "#000000",
            borderTopWidth: 1,
            borderTopColor: "rgba(255,255,255,0.06)",
          }}>
          {draft.step === 1 ? (
            <View style={{ gap: 12 }}>
              <PrimaryButton
                onPress={handleGetSuggestions}
                disabled={!canContinue || ai.isLoading}
                loading={ai.isLoading}
                accessibilityLabel="Suggest budget with AI"
                style={{ width: "100%", opacity: canContinue ? 1 : 0.5 }}>
                {ai.isLoading ? "Generating…" : "Suggest budget"}
              </PrimaryButton>

              <View style={{ flexDirection: "row", gap: 10 }}>
                <AnimatedView style={[{ flex: 1 }, backBtnStyle]}>
                  <SecondaryButton onPress={goBack}>Back</SecondaryButton>
                </AnimatedView>
                <SecondaryButton
                  onPress={goNext}
                  disabled={!canContinue || ai.isLoading}
                  accessibilityLabel="Continue with manual setup"
                  style={{ flex: 1, opacity: canContinue && !ai.isLoading ? 1 : 0.5 }}>
                  Continue manually
                </SecondaryButton>
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: "row", gap: 10 }}>
              <AnimatedView style={[{ flex: 1 }, backBtnStyle]}>
                <SecondaryButton onPress={goBack}>Back</SecondaryButton>
              </AnimatedView>

              {draft.step < totalSteps - 1 ? (
                <PrimaryButton
                  onPress={goNext}
                  style={{ flex: 1 }}>
                  Continue
                </PrimaryButton>
              ) : (
                <PrimaryButton
                  onPress={handleFinish}
                  loading={loading}
                  disabled={loading}
                  style={{ flex: 1 }}>
                  {loading ? "Saving…" : editMode ? "Save changes" : "Apply this budget"}
                </PrimaryButton>
              )}
            </View>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}
