import { LAUNCH_TIMING, SkiaLaunchWordmark } from "@/components/launch/SkiaLaunchWordmark";
import { authTokens } from "@/constants/authTokens";
import { LAUNCH_MOTION } from "@/constants/launchMotion";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

const ANIMATION_MS = LAUNCH_TIMING.durationMs;
const EXIT_MS = LAUNCH_MOTION.exitFadeMs;
/** Start even if Skia's font load callback never fires, so the native splash can't stick. */
const START_FALLBACK_MS = LAUNCH_MOTION.startFallbackMs;
const MAX_OVERLAY_MS = LAUNCH_MOTION.maxOverlayMs;

type Props = {
  /** Called once the Skia canvas has painted; hide the native splash here. */
  onVisible: () => Promise<void>;
  appReady: boolean;
};

/** Black-screen Skia wordmark that folds into the CW monogram. */
export function AnimatedLaunchScreen({ onVisible, appReady }: Props) {
  const reducedMotion = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [done, setDone] = useState(false);
  const [animationDone, setAnimationDone] = useState(false);
  const started = useRef(false);
  const startedAt = useRef<number | null>(null);

  const progress = useSharedValue(0);
  const overlay = useSharedValue(1);

  const start = useCallback(async () => {
    if (started.current) return;
    started.current = true;
    // Root startup can hold back the first Skia paint for seconds. Keep the
    // native splash up until two frames have passed, so that wait is not black.
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    startedAt.current = Date.now();
    // Hiding the native splash must not hold this overlay open if the native
    // promise stalls. The hard overlay deadline below owns the final bound.
    void onVisible().catch(() => undefined);
    const finishAnimation = (finished?: boolean) => {
      "worklet";
      if (finished) runOnJS(setAnimationDone)(true);
    };

    // The delay runs on the UI thread while the native splash fades away.
    progress.set(withDelay(
      LAUNCH_MOTION.startDelayMs,
      withTiming(1, {
        duration: reducedMotion ? LAUNCH_MOTION.reducedMotionDurationMs : ANIMATION_MS,
        easing: Easing.linear,
      }, finishAnimation),
    ));
  }, [onVisible, progress, reducedMotion]);

  useEffect(() => {
    if (!animationDone || !appReady) return;
    overlay.set(withTiming(0, {
      duration: reducedMotion ? LAUNCH_MOTION.exitFadeMs : EXIT_MS,
      easing: Easing.inOut(Easing.cubic),
    }, (finished) => {
      if (finished) runOnJS(setDone)(true);
    }));
  }, [animationDone, appReady, overlay, reducedMotion]);

  useEffect(() => {
    if (done) return;
    const fallback = setTimeout(start, START_FALLBACK_MS);
    let hardStop: ReturnType<typeof setTimeout>;
    const stopWhenOverdue = () => {
      // The deadline runs from the animation start, so a late start still plays
      // and the native splash is never left up behind a removed overlay.
      const remaining = startedAt.current === null
        ? MAX_OVERLAY_MS
        : startedAt.current + MAX_OVERLAY_MS - Date.now();
      if (remaining > 0) {
        hardStop = setTimeout(stopWhenOverdue, remaining);
      } else if (appReady) {
        setDone(true);
      }
    };
    hardStop = setTimeout(stopWhenOverdue, MAX_OVERLAY_MS);
    return () => {
      clearTimeout(fallback);
      clearTimeout(hardStop);
    };
  }, [appReady, done, start]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: overlay.value }));

  if (done) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.overlay, overlayStyle]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <SkiaLaunchWordmark
        width={width}
        height={height}
        progress={progress}
        reducedMotion={reducedMotion}
        onReady={start}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    backgroundColor: authTokens.launchBackground,
    zIndex: 1000,
    elevation: 1000,
  },
});
