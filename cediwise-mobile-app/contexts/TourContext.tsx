import { CediTourCard } from "@/components/tour/CediTourCard";
import {
  ONBOARDING_END_STEP_KEYS,
  ONBOARDING_CONTINUING_END_KEYS,
  ONBOARDING_SEGMENT_FIRST_STEP_KEYS,
  ONBOARDING_STEP_GROUPS,
  STEPS_ORDER,
} from "@/constants/tourSteps";
import {
  TOUR_START_DELAY_MS,
  tourTokens,
} from "@/constants/tourTokens";
import {
  AccountOnboardingRecord,
  clearOnboardingLocalCache,
  getAccountOnboardingRecord,
  getOnboardingStatus,
  resumeOnboardingRemotePersist,
  setOnboardingStatus,
  upsertAccountOnboardingRecord,
  type OnboardingStateKey,
  type OnboardingStatus,
} from "@/utils/onboardingState";
import {
  clearPostVitalsHomeFirstOnboarding,
  completePostVitalsHomeTour,
  hydratePostVitalsHomeFirstOnboarding,
  isPostVitalsAwaitingHomeTour,
  isTourPersistenceCancelled,
  resetTourPersistence,
} from "@/utils/tourSessionGuard";
import { router } from "expo-router";
import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  TourProvider as LumenTourProvider,
  useTour,
  type CardProps,
} from "react-native-lumen";

import { useAuth } from "../hooks/useAuth";
import { usePersonalizationStatus } from "../hooks/usePersonalizationStatus";
import { analytics } from "../utils/analytics";
import {
  clearHomeTourProgress,
  hydrateHomeTourProgress,
  isHomeTourDone,
  markHomeTourDone,
} from "../utils/tourHomeProgress";
import { clearTourSeen } from "../utils/tourStorage";
import { getHomeTourEndDestination } from "../utils/tourNavigation";

type TourEndReason = "completed" | "skipped";
type OnboardingSegment = "home" | "budget";
type State1BudgetStepKey =
  | "state1-budget-personalization"
  | "state1-budget-payday";

type ActiveRun = {
  state: OnboardingStateKey;
  segment: OnboardingSegment;
  firstStep: string;
  isReplay: boolean;
};

type TourContextType = {
  startHomeTour: () => void;
  startBudgetTour: (stepKey?: State1BudgetStepKey) => void;
  startActiveOnboardingIfEligible: (
    segment: OnboardingSegment,
    options?: { state1BudgetStepKey?: State1BudgetStepKey }
  ) => Promise<void>;
  activeOnboardingState: OnboardingStateKey | null;
  onboardingLoaded: boolean;
  state1Status: OnboardingStatus | null;
  state2Status: OnboardingStatus | null;
  currentReplayState: OnboardingStateKey | null;
  isTourActive: boolean;
  resetTourSeen: () => Promise<void>;
};

const TourContext = createContext<TourContextType | null>(null);

export const useTourContext = () => {
  const context = useContext(TourContext);
  if (!context) {
    throw new Error("useTourContext must be used within TourProvider");
  }
  return context;
};

const NO_OP_TOUR_CONTEXT: TourContextType = {
  startHomeTour: () => { },
  startBudgetTour: () => { },
  startActiveOnboardingIfEligible: async () => { },
  activeOnboardingState: null,
  onboardingLoaded: false,
  state1Status: null,
  state2Status: null,
  currentReplayState: null,
  isTourActive: false,
  resetTourSeen: async () => { },
};

export function TourProviderFallback({ children }: { children: ReactNode }) {
  return (
    <LumenTourProvider stepsOrder={[]} config={{ renderCard: () => null }}>
      <TourContext.Provider value={NO_OP_TOUR_CONTEXT}>
        {children}
      </TourContext.Provider>
    </LumenTourProvider>
  );
}

export function TourProvider({ children }: { children: ReactNode }) {
  const activeRunRef = useRef<ActiveRun | null>(null);
  const onTourEndRef = useRef<(reason: TourEndReason) => void>(() => { });

  const renderCardWithHandler = useCallback((props: CardProps) => {
    const handleStop = () => {
      onTourEndRef.current("skipped");
      props.stop();
    };

    const handleNext = () => {
      const isLastStep = props.isLast || ONBOARDING_END_STEP_KEYS.has(props.step.key);
      if (isLastStep) {
        onTourEndRef.current("completed");
        if (props.step.key === "state1-home-budget-tab") {
          props.stop();
          return;
        }
      }
      props.next();
    };

    return (
      <CediTourCard
        {...props}
        isFirst={ONBOARDING_SEGMENT_FIRST_STEP_KEYS.has(props.step.key)}
        isLast={props.isLast || (ONBOARDING_END_STEP_KEYS.has(props.step.key) && !ONBOARDING_CONTINUING_END_KEYS.has(props.step.key))}
        nextLabel={props.step.key === "state1-home-budget-tab" ? "Go" : undefined}
        next={handleNext}
        prev={props.prev}
        stop={handleStop}
      />
    );
  }, []);

  return (
    <LumenTourProvider
      key="cediwise-tour"
      stepsOrder={[...STEPS_ORDER]}
      backdropOpacity={0.65}
      config={{
        springConfig: {
          damping: 120,
          mass: 1,
          stiffness: 900,
          overshootClamping: true,
        },
        renderCard: renderCardWithHandler,
        preventInteraction: true,
        tooltipStyles: {
          backgroundColor: "transparent",
        },
        zoneStyle: {
          borderWidth: tourTokens.zone.borderWidth,
          borderColor: tourTokens.zone.borderColor,
        },
      }}>
      <TourContextInner
        activeRunRef={activeRunRef}
        onTourEndRef={onTourEndRef}>
        {children}
      </TourContextInner>
    </LumenTourProvider>
  );
}

function TourContextInner({
  children,
  activeRunRef,
  onTourEndRef,
}: {
  children: ReactNode;
  activeRunRef: React.MutableRefObject<ActiveRun | null>;
  onTourEndRef: React.MutableRefObject<(reason: TourEndReason) => void>;
}) {
  const { user, isLoading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const personalization = usePersonalizationStatus(userId);
  const { start, currentStep } = useTour();
  // `start` only knows the steps registered at its render, so the delayed call
  // below must use the latest one.
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  }, [start]);

  const [record, setRecord] = useState<AccountOnboardingRecord | null>(null);
  const [onboardingLoaded, setOnboardingLoaded] = useState(false);
  const [activeOnboardingState, setActiveOnboardingState] =
    useState<OnboardingStateKey | null>(null);
  const [currentReplayState, setCurrentReplayState] =
    useState<OnboardingStateKey | null>(null);
  const [isTourActive, setIsTourActive] = useState(false);
  const [lastPersonalizationComplete, setLastPersonalizationComplete] =
    useState<boolean | null>(null);

  const state1Status = record?.state1Status ?? null;
  const state2Status = record?.state2Status ?? null;

  const loadRecord = useCallback(async () => {
    if (!userId) {
      setRecord(null);
      setOnboardingLoaded(true);
      return;
    }
    resetTourPersistence();
    resumeOnboardingRemotePersist();
    await hydratePostVitalsHomeFirstOnboarding(userId);
    await hydrateHomeTourProgress(userId);
    const nextRecord = await getAccountOnboardingRecord(userId);
    setRecord(nextRecord);
    setOnboardingLoaded(true);
  }, [userId]);

  useEffect(() => {
    if (authLoading) return;
    void loadRecord();
  }, [authLoading, loadRecord]);

  const persistRecord = useCallback(
    async (nextRecord: AccountOnboardingRecord) => {
      setRecord(nextRecord);
      if (!userId || isTourPersistenceCancelled()) return;
      try {
        await upsertAccountOnboardingRecord(nextRecord);
      } catch {
        // upsertAccountOnboardingRecord logs and keeps local cache
      }
    },
    [userId]
  );

  const startRun = useCallback(
    async (run: ActiveRun) => {
      if (!userId || !record || isTourPersistenceCancelled()) return;

      activeRunRef.current = run;
      setIsTourActive(true);
      setActiveOnboardingState(run.state);
      if (run.isReplay) {
        setCurrentReplayState(run.state);
      }

      setTimeout(() => startRef.current(run.firstStep), TOUR_START_DELAY_MS);
    },
    [activeRunRef, record, userId]
  );

  // A run counts as started only once one of its steps is on screen.
  useEffect(() => {
    const run = activeRunRef.current;
    if (!currentStep || !run || !record) return;
    if (getOnboardingStatus(record, run.state) !== "never_seen") return;
    void persistRecord(setOnboardingStatus(record, run.state, "in_progress"));
  }, [activeRunRef, currentStep, persistRecord, record]);

  const getActiveState = useCallback(
    (setupCompleted: boolean): OnboardingStateKey =>
      setupCompleted ? "state_2_personalized" : "state_1_unpersonalized",
    []
  );

  const startHomeTour = useCallback(() => {
    if (!record) return;
    const replayState = personalization.setupCompleted
      ? "state_2_personalized"
      : "state_1_unpersonalized";
    const group =
      replayState === "state_2_personalized"
        ? ONBOARDING_STEP_GROUPS.state2Home
        : ONBOARDING_STEP_GROUPS.state1Home;
    void startRun({
      state: group.state,
      segment: group.segment,
      firstStep: group.firstStep,
      isReplay: true,
    });
  }, [personalization.setupCompleted, record, startRun]);

  const startBudgetTour = useCallback(
    (stepKey?: State1BudgetStepKey) => {
      if (!record) return;
      const replayState = personalization.setupCompleted
        ? "state_2_personalized"
        : "state_1_unpersonalized";

      if (replayState === "state_2_personalized") {
        const group = ONBOARDING_STEP_GROUPS.state2Budget;
        void startRun({
          state: group.state,
          segment: group.segment,
          firstStep: group.firstStep,
          isReplay: true,
        });
        return;
      }

      const group =
        stepKey === "state1-budget-payday"
          ? ONBOARDING_STEP_GROUPS.state1BudgetPayday
          : personalization.hasProfile
            ? ONBOARDING_STEP_GROUPS.state1BudgetPayday
            : ONBOARDING_STEP_GROUPS.state1BudgetPersonalization;
      void startRun({
        state: group.state,
        segment: group.segment,
        firstStep: group.firstStep,
        isReplay: true,
      });
    },
    [personalization.hasProfile, personalization.setupCompleted, record, startRun]
  );

  const startActiveOnboardingIfEligible = useCallback(
    async (
      segment: OnboardingSegment,
      options?: { state1BudgetStepKey?: State1BudgetStepKey }
    ) => {
      if (!record || !userId) return;

      const activeState = personalization.setupCompleted
        ? "state_2_personalized"
        : "state_1_unpersonalized";

      const status = getOnboardingStatus(record, activeState);
      if (status === "dismissed" || status === "completed" || status === "invalidated") {
        return;
      }
      if (activeRunRef.current) {
        return;
      }
      if (segment === "home" && isHomeTourDone(userId, activeState)) {
        return;
      }

      if (
        segment === "budget" &&
        activeState === "state_2_personalized" &&
        isPostVitalsAwaitingHomeTour(userId)
      ) {
        return;
      }

      const group =
        activeState === "state_2_personalized"
          ? segment === "home"
            ? ONBOARDING_STEP_GROUPS.state2Home
            : ONBOARDING_STEP_GROUPS.state2Budget
          : segment === "home"
            ? ONBOARDING_STEP_GROUPS.state1Home
            : options?.state1BudgetStepKey === "state1-budget-payday"
              ? ONBOARDING_STEP_GROUPS.state1BudgetPayday
              : ONBOARDING_STEP_GROUPS.state1BudgetPersonalization;

      await startRun({
        state: group.state,
        segment: group.segment,
        firstStep: group.firstStep,
        isReplay: false,
      });
    },
    [activeRunRef, personalization.setupCompleted, record, startRun, userId]
  );

  const invalidateState1AndPromoteToState2 = useCallback(async () => {
    if (!record || !userId || isTourPersistenceCancelled()) return;

    const now = new Date().toISOString();
    let nextRecord = setOnboardingStatus(record, "state_1_unpersonalized", "invalidated", now);
    nextRecord = {
      ...nextRecord,
      state1CompletedAt: null,
      state1DismissedAt: null,
    };
    setActiveOnboardingState("state_2_personalized");
    activeRunRef.current = null;
    setIsTourActive(false);
    await persistRecord(nextRecord);
  }, [activeRunRef, persistRecord, record, userId]);

  useEffect(() => {
    if (!userId || !onboardingLoaded || personalization.isLoading) return;
    const setupCompleted = personalization.setupCompleted;
    const resolvedState = getActiveState(setupCompleted);
    setActiveOnboardingState((current) =>
      current === resolvedState ? current : resolvedState
    );

    if (lastPersonalizationComplete === null) {
      setLastPersonalizationComplete(setupCompleted);
      return;
    }

    if (!lastPersonalizationComplete && setupCompleted) {
      setLastPersonalizationComplete(true);
      void invalidateState1AndPromoteToState2();
      return;
    }

    if (lastPersonalizationComplete !== setupCompleted) {
      setLastPersonalizationComplete(setupCompleted);
    }
  }, [
    getActiveState,
    invalidateState1AndPromoteToState2,
    lastPersonalizationComplete,
    onboardingLoaded,
    personalization.isLoading,
    personalization.setupCompleted,
    userId,
  ]);

  const handleTourEnd = useCallback(
    async (reason: TourEndReason) => {
      const run = activeRunRef.current;
      if (!run || !record || !userId || isTourPersistenceCancelled()) return;

      activeRunRef.current = null;
      setIsTourActive(false);
      setCurrentReplayState(null);

      // Marked before any await so a Home re-focus cannot restart the tour.
      if (run.segment === "home") {
        void markHomeTourDone(userId, run.state);
      }

      if (reason === "skipped") {
        if (run.segment === "home") {
          const awaitingPostVitalsBudgetTour =
            isPostVitalsAwaitingHomeTour(userId);
          const destination = getHomeTourEndDestination(
            reason,
            awaitingPostVitalsBudgetTour,
          );
          if (destination) {
            await completePostVitalsHomeTour(userId);
            router.push(destination);
            return;
          }
        }

        const dismissedRecord = setOnboardingStatus(record, run.state, "dismissed");
        setActiveOnboardingState(run.state);
        await persistRecord(dismissedRecord);
        if (run.state === "state_2_personalized" && run.segment === "budget") {
          await clearPostVitalsHomeFirstOnboarding(userId);
          analytics.tourSkippedCoreBudget({ userId });
        }
        return;
      }

      if (run.segment === "home") {
        setActiveOnboardingState(run.state);
        const awaitingPostVitalsBudgetTour =
          isPostVitalsAwaitingHomeTour(userId);
        const destination = getHomeTourEndDestination(
          reason,
          awaitingPostVitalsBudgetTour,
        );
        if (awaitingPostVitalsBudgetTour) {
          await completePostVitalsHomeTour(userId);
        }
        if (destination) router.push(destination);
        return;
      }

      const completedRecord = setOnboardingStatus(record, run.state, "completed");
      setActiveOnboardingState(run.state);
      await persistRecord(completedRecord);
      if (run.state === "state_2_personalized") {
        await clearPostVitalsHomeFirstOnboarding(userId);
        analytics.tourCompletedCoreBudget({ userId });
      }
    },
    [activeRunRef, persistRecord, record, userId]
  );

  useEffect(() => {
    onTourEndRef.current = (reason: TourEndReason) => {
      void handleTourEnd(reason);
    };
  }, [handleTourEnd, onTourEndRef]);

  const resetTourSeen = useCallback(async () => {
    if (!userId) return;
    // A reset can be invoked after an interrupted tour whose library stop
    // callback did not settle. Clear its in-memory run before re-qualifying
    // onboarding, or the next eligible Home focus is treated as already active.
    activeRunRef.current = null;
    await clearTourSeen(userId);
    await clearHomeTourProgress(userId);
    await clearOnboardingLocalCache(userId);
    const baseRecord = record ?? (await getAccountOnboardingRecord(userId));
    const nextRecord: AccountOnboardingRecord = {
      ...baseRecord,
      state1Status: "never_seen" as OnboardingStatus,
      state1SeenAt: null,
      state1CompletedAt: null,
      state1DismissedAt: null,
      state1InvalidatedAt: null,
      state2Status: "never_seen" as OnboardingStatus,
      state2SeenAt: null,
      state2CompletedAt: null,
      state2DismissedAt: null,
    };
    await persistRecord(nextRecord);
    setActiveOnboardingState(null);
    setCurrentReplayState(null);
    setIsTourActive(false);
  }, [persistRecord, record, userId]);

  const value = useMemo<TourContextType>(
    () => ({
      startHomeTour,
      startBudgetTour,
      startActiveOnboardingIfEligible,
      activeOnboardingState,
      onboardingLoaded,
      state1Status,
      state2Status,
      currentReplayState,
      isTourActive,
      resetTourSeen,
    }),
    [
      activeOnboardingState,
      currentReplayState,
      isTourActive,
      onboardingLoaded,
      resetTourSeen,
      startActiveOnboardingIfEligible,
      startBudgetTour,
      startHomeTour,
      state1Status,
      state2Status,
    ]
  );

  return (
    <TourContext.Provider value={value}>
      {children}
    </TourContext.Provider>
  );
}
