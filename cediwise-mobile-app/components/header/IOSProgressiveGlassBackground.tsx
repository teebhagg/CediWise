import React from "react";
import { StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "@react-native-masked-view/masked-view";
import Animated, {
  createAnimatedComponent,
  Extrapolation,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  type SharedValue,
} from "react-native-reanimated";

import { DESIGN_TOKENS } from "@/constants/designTokens";
import {
  getExpandedHeaderBlurIntensity,
  getExpandedHeaderCollapseProgress,
} from "@/utils/headerMotion";

const BLUR_PROGRESS_STOPS = [...DESIGN_TOKENS.motion.expandedHeader.progressiveBlur.progressStops];
const BLUR_OPACITY_STOPS = [...DESIGN_TOKENS.motion.expandedHeader.progressiveBlur.opacityStops];
const AnimatedBlurView = createAnimatedComponent(BlurView);

type IOSProgressiveGlassBackgroundProps = {
  scrollY?: SharedValue<number>;
  collapseRange?: number;
};

/**
 * Progressive blur for header content UIKit does not cover (the bottom slot, and
 * the whole header before iOS 26). The iOS 26 navigation bar draws its own.
 */
export function IOSProgressiveGlassBackground({
  scrollY,
  collapseRange = 0,
}: IOSProgressiveGlassBackgroundProps) {
  const reduceMotion = useReducedMotion();
  const progress = useDerivedValue(() => {
    if (!scrollY) return 1;
    const value = getExpandedHeaderCollapseProgress(scrollY.value, collapseRange);
    return reduceMotion ? (value >= 0.5 ? 1 : 0) : value;
  }, [collapseRange, reduceMotion, scrollY]);
  const glassStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      progress.value,
      BLUR_PROGRESS_STOPS,
      BLUR_OPACITY_STOPS,
      Extrapolation.CLAMP,
    ),
  }), [progress]);
  const blurAnimatedProps = useAnimatedProps(() => ({
    intensity: getExpandedHeaderBlurIntensity(progress.value),
  }), [progress]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, glassStyle]}>
        {/* Full blur at the top, fading to nothing: no hard band edge. */}
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <LinearGradient
              colors={["transparent", "#000", "#000", "transparent"]}
              locations={[0, 0.3, 0.6, 1]}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          <AnimatedBlurView
            intensity={DESIGN_TOKENS.motion.expandedHeader.progressiveBlur.intensity}
            animatedProps={blurAnimatedProps}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
        </MaskedView>
      </Animated.View>
    </View>
  );
}
