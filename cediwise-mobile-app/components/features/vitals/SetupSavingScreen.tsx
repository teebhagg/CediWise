import { Image } from "expo-image";
import { useEffect } from "react";
import { AccessibilityInfo, Text, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

const LOGO = require("../../../assets/images/logo/cediwise-transparent-emerald-logo.png");
const BAR_WIDTH = 260;

/**
 * `target` is where the bar moves when a stage starts; `ceiling` is how far it
 * may creep while that stage is still running. Only `done` fills the bar.
 */
const STAGES = {
  income: { label: "Saving your income…", target: 0.15, ceiling: 0.28 },
  budget: { label: "Building your budget…", target: 0.32, ceiling: 0.6 },
  recurring: { label: "Adding your recurring expenses…", target: 0.64, ceiling: 0.72 },
  balance: { label: "Balancing your categories…", target: 0.76, ceiling: 0.82 },
  profile: { label: "Saving your profile…", target: 0.85, ceiling: 0.95 },
  done: { label: "All set", target: 1, ceiling: 1 },
} as const;

export type SetupSavingStage = keyof typeof STAGES;

const easeInOut = Easing.inOut(Easing.cubic);

export function SetupSavingScreen({
  stage,
  onFull,
}: {
  stage: SetupSavingStage;
  /** Called once the bar has visibly filled. */
  onFull: () => void;
}) {
  const progress = useSharedValue(0);
  const pulse = useSharedValue(1);
  const { label, target, ceiling } = STAGES[stage];

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(label);
    if (stage === "done") {
      pulse.set(withTiming(1, { duration: 150 }));
      progress.set(
        withTiming(1, { duration: 600, easing: easeInOut }, () => {
          runOnJS(onFull)();
        }),
      );
      return;
    }
    progress.set(
      withSequence(
        withTiming(target, { duration: 500, easing: easeInOut }),
        withTiming(ceiling, { duration: 12000, easing: easeInOut }),
      ),
    );
  }, [ceiling, label, onFull, progress, pulse, stage, target]);

  // A gentle pulse shows work is continuing when a stage takes a while.
  useEffect(() => {
    pulse.set(
      withRepeat(withTiming(0.55, { duration: 700, easing: easeInOut }), -1, true),
    );
  }, [pulse]);

  const fillStyle = useAnimatedStyle(() => ({
    width: BAR_WIDTH * progress.value,
    opacity: pulse.value,
  }));

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#000000" }}>
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 24,
          marginTop: -60,
        }}>
        <Image source={LOGO} contentFit="contain" style={{ width: 120, height: 120 }} />
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={label}
          style={{
            width: BAR_WIDTH,
            height: 6,
            borderRadius: 999,
            backgroundColor: "rgba(148,163,184,0.30)",
            marginTop: 22,
            overflow: "hidden",
          }}>
          <Animated.View
            style={[{ height: 6, borderRadius: 999, backgroundColor: "#22C55E" }, fillStyle]}
          />
        </View>
        <Animated.View key={stage} entering={FadeIn.duration(250)}>
          <Text
            style={{
              marginTop: 28,
              color: "#94A3B8",
              fontFamily: "Figtree-SemiBold",
              fontSize: 14,
              lineHeight: 20,
              textAlign: "center",
            }}>
            {label}
          </Text>
        </Animated.View>
      </View>
    </SafeAreaView>
  );
}
