import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import {
  loadQuizComparisonState,
  QUIZ_COMPARISON_TIMEOUT_MS,
} from "@/utils/literacyAttemptQueryState";
import { supabase } from "@/utils/supabase";
import { Stack, useLocalSearchParams } from "expo-router";
import { Sparkles } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import Animated, {
  FadeInDown,
  useDerivedValue,
  useAnimatedProps,
  useReducedMotion,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";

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
      accessibilityLabel={`Your latest score is higher than ${safePercentile}% of other learners who took this quiz version.`}
      className="h-[172px] w-[172px] items-center justify-center"
    >
      <View className="absolute h-[156px] w-[156px] rounded-full bg-emerald-400/[0.04]" />
      <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
        <Defs>
          <LinearGradient id="scoreArc" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#68E0B5" />
            <Stop offset="1" stopColor="#36B98D" />
          </LinearGradient>
        </Defs>
        <Circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke="rgba(148,163,184,0.15)"
          strokeWidth={STROKE_WIDTH}
        />
        <AnimatedCircle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke="url(#scoreArc)"
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
          strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
          animatedProps={animatedArcProps}
          transform={`rotate(-90 ${CENTER} ${CENTER})`}
        />
      </Svg>
      <View pointerEvents="none" className="absolute items-center justify-center">
        <Text className="text-[38px] font-bold leading-[44px] text-white">
          {safePercentile}%
        </Text>
        <Text className="mt-0.5 text-[10px] font-semibold uppercase tracking-[1.4px] text-emerald-200/80">
          percentile
        </Text>
      </View>
    </View>
  );
}

function LoadingDonut() {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Loading your anonymous quiz comparison"
      className="h-[172px] w-[172px] items-center justify-center"
    >
      <View className="absolute h-[156px] w-[156px] rounded-full bg-emerald-400/[0.04]" />
      <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
        <Circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke="rgba(148,163,184,0.15)"
          strokeWidth={STROKE_WIDTH}
        />
        <Circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke="#68E0B5"
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
          strokeDasharray={`${CIRCUMFERENCE * 0.22} ${CIRCUMFERENCE * 0.78}`}
          transform={`rotate(-90 ${CENTER} ${CENTER})`}
        />
      </Svg>
      <View pointerEvents="none" className="absolute items-center justify-center">
        <Text className="text-[32px] font-semibold leading-10 text-emerald-100">···</Text>
        <Text className="mt-0.5 text-[10px] font-semibold uppercase tracking-[1.4px] text-emerald-200/80">
          checking
        </Text>
      </View>
    </View>
  );
}

function ComparisonCard({
  state,
  onRetry,
}: {
  state: ComparisonViewState;
  onRetry: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const hasResult = state.threshold && state.percentile !== null;

  return (
    <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(380)}>
      <Card padding="md" style={{ marginTop: 20 }}>
        {hasResult ? (
          <View className="items-center">
            <View className="mb-3 flex-row items-center gap-2 self-start">
              <Sparkles size={15} color="#72DDB7" />
              <Text className="text-[11px] font-semibold uppercase tracking-[1.5px] text-emerald-200/80">
                Your quiz result
              </Text>
            </View>
            <PercentileDonut percentile={state.percentile!} />
            <Text className="mt-3 text-center text-[19px] font-semibold leading-6 text-white">
              Ahead of {state.percentile}% of learners
            </Text>
            <Text className="mt-2 text-center text-[13px] leading-5 text-slate-400">
              Compared with learners who took this quiz version.
            </Text>
            <View className="mt-4 h-px w-full bg-white/[0.07]" />
            <Text className="mt-3 text-center text-[11px] leading-4 text-slate-500">
              Only an anonymous percentile is shown. Peer scores and identities are never displayed.
            </Text>
          </View>
        ) : state.loading ? (
          <View className="items-center">
            <View className="mb-3 flex-row items-center gap-2 self-start">
              <Sparkles size={15} color="#72DDB7" />
              <Text className="text-[11px] font-semibold uppercase tracking-[1.5px] text-emerald-200/80">
                Your quiz result
              </Text>
            </View>
            <LoadingDonut />
            <Text className="mt-3 text-center text-[19px] font-semibold leading-6 text-white">
              Checking your comparison
            </Text>
            <Text className="mt-2 text-center text-[13px] leading-5 text-slate-400">
              Comparing your latest score with learners who took this quiz version.
            </Text>
            <View className="mt-4 h-px w-full bg-white/[0.07]" />
            <Text className="mt-3 text-center text-[11px] leading-4 text-slate-500">
              Only an anonymous percentile is shown. Peer scores and identities are never displayed.
            </Text>
          </View>
        ) : (
          <Text accessibilityLiveRegion="polite" className="text-white">
            {state.error
              ? "Comparison is unavailable right now."
              : "Not enough learners to show a comparison yet. At least 20 other learners must have attempted this quiz version."}
          </Text>
        )}
        {!hasResult && !state.loading ? (
          state.error ? (
            <>
              <Text accessibilityLiveRegion="polite" className="mt-2 text-xs leading-5 text-slate-400">
                Check your connection, then retry the comparison.
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Retry quiz comparison"
                onPress={onRetry}
                className="mt-4 min-h-[44px] items-center justify-center self-center rounded-full border border-emerald-300/30 bg-emerald-400/10 px-6 active:bg-emerald-400/20"
              >
                <Text className="text-sm font-semibold text-emerald-200">Try again</Text>
              </Pressable>
            </>
          ) : (
            <Text className="mt-2 text-xs text-slate-400">
              Only an anonymous percentile is shown. Peer scores and identities are never displayed.
            </Text>
          )
        ) : null}
      </Card>
    </Animated.View>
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
    <View className="flex-1 bg-slate-950">
      {usesIOS26NativeHeader() ? <Stack.Screen options={{ title: "Quiz comparison", headerLargeTitle: false, headerBackButtonDisplayMode: "minimal" }} /> : <StandardHeader title="Quiz comparison" leading={<BackButton />} centered />}
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: getStandardHeaderBodyOffsetTop(insets.top),
          paddingBottom: 32,
        }}
        showsVerticalScrollIndicator={false}
        {...headerScrollIndicator}
      >
        <ComparisonCard state={visibleState} onRetry={() => setRetryAttempt((attempt) => attempt + 1)} />
      </ScrollView>
    </View>
  );
}
