import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import {
  loadQuizComparisonState,
  QUIZ_COMPARISON_TIMEOUT_MS,
} from "@/utils/literacyAttemptQueryState";
import { supabase } from "@/utils/supabase";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import Animated, {
  useDerivedValue,
  useAnimatedProps,
  useReducedMotion,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";

const RING_SIZE = 164;
const CENTER = RING_SIZE / 2;
const RADIUS = 65;
const STROKE_WIDTH = 12;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type ComparisonViewState = {
  loading: boolean;
  threshold: boolean;
  percentile: number | null;
  error: boolean;
};

function PercentileDonut({ percentile }: { percentile: number }) {
  const reduceMotion = useReducedMotion();
  const safePercentile = Math.min(100, Math.max(0, percentile));
  const progress = useDerivedValue(
    () =>
      withTiming(safePercentile / 100, {
        duration: reduceMotion ? 0 : 900,
      }),
    [reduceMotion, safePercentile],
  );
  const animatedArcProps = useAnimatedProps(() => ({
    strokeDashoffset: CIRCUMFERENCE * (1 - progress.value),
  }));

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Your latest score is higher than ${safePercentile}% of other learners.`}
      className="h-[172px] w-[172px] items-center justify-center"
    >
      <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
        <Circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke="#1E293B"
          strokeWidth={STROKE_WIDTH}
        />
        <AnimatedCircle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke="#10B981"
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
          strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
          animatedProps={animatedArcProps}
          transform={`rotate(-90 ${CENTER} ${CENTER})`}
        />
      </Svg>
      <View pointerEvents="none" className="absolute items-center justify-center">
        <Text style={projectStyles.amount} maxFontSizeMultiplier={1.3}>{safePercentile}%</Text>
      </View>
    </View>
  );
}

function Comparison({ state, onRetry }: { state: ComparisonViewState; onRetry: () => void }) {
  if (state.loading) {
    return (
      <View style={{ alignItems: "center", gap: 16 }}>
        <ActivityIndicator color="#34D399" />
        <Text accessibilityLiveRegion="polite" style={projectStyles.body}>Comparing your score…</Text>
      </View>
    );
  }
  if (state.error) {
    return (
      <View style={{ gap: 24 }}>
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={projectStyles.title}>We couldn’t compare your score</Text>
          <Text accessibilityLiveRegion="polite" style={projectStyles.body}>Check your connection and try again.</Text>
        </View>
        <PrimaryButton onPress={onRetry}>Try again</PrimaryButton>
      </View>
    );
  }
  if (!state.threshold || state.percentile === null) {
    return (
      <View style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={projectStyles.title}>Not enough scores yet</Text>
        <Text accessibilityLiveRegion="polite" style={projectStyles.body}>
          We compare scores once at least 20 other people have taken this quiz. Check back later.
        </Text>
      </View>
    );
  }
  return (
    <View style={{ alignItems: "center", gap: 24 }}>
      <PercentileDonut percentile={state.percentile} />
      <Text accessibilityRole="header" style={[projectStyles.title, { textAlign: "center" }]}>
        {state.percentile > 0 ? `You scored higher than ${state.percentile}% of learners` : "No one has scored lower than you yet"}
      </Text>
      <Text style={[projectStyles.body, { textAlign: "center" }]}>This compares your latest score with other people who took the same quiz.</Text>
    </View>
  );
}

export default function LiteracyScoreboardScreen() {
  const insets = useSafeAreaInsets();
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { lessonId, version } = useLocalSearchParams<{
    lessonId: string;
    version: string;
  }>();
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [resolvedState, setResolvedState] = useState<{
    requestKey: string;
    state: ComparisonViewState;
  } | null>(null);
  const requestKey = JSON.stringify([lessonId, version, retryAttempt]);
  const canLoadComparison = Boolean(supabase && lessonId && version);

  useEffect(() => {
    let active = true;
    if (!supabase || !lessonId || !version) return;

    const client = supabase;
    void loadQuizComparisonState((signal) =>
      client
        .rpc("get_lesson_quiz_percentile", {
          p_lesson_id: lessonId,
          p_quiz_version: version,
        })
        .abortSignal(signal),
      QUIZ_COMPARISON_TIMEOUT_MS,
    ).then((nextState) => {
      if (active) setResolvedState({ requestKey, state: nextState });
    });

    return () => {
      active = false;
    };
  }, [lessonId, requestKey, version]);

  const visibleState = canLoadComparison
    ? resolvedState?.requestKey === requestKey
      ? resolvedState.state
      : { loading: true, threshold: false, percentile: null, error: false }
    : { loading: false, threshold: false, percentile: null, error: true };

  return (
    <View className="flex-1 bg-black">
      <StandardHeader title="Quiz comparison" leading={<BackButton />} centered />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: getStandardHeaderBodyOffsetTop(insets.top),
          paddingBottom: 32,
        }}
        showsVerticalScrollIndicator={false}
        {...headerScrollIndicator}
      >
        <Comparison state={visibleState} onRetry={() => setRetryAttempt((attempt) => attempt + 1)} />
        <Text style={[projectStyles.small, { marginTop: 32 }]}>Nobody can see your score or your name, and you can’t see theirs.</Text>
      </ScrollView>
    </View>
  );
}
