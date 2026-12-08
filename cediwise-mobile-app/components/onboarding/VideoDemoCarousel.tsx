import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  useReducedMotion,
  withTiming,
  withSpring,
} from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft } from "lucide-react-native";

import { Button as HeroNativeButton } from "@/components/PlatformButton";
import { ONBOARDING_DEMO_SLIDES } from "@/constants/onboardingDemos";
import {
  getOnboardingDemoVideoSize,
  getOnboardingProgressButtonWidth,
  ONBOARDING_DEMO_VIDEO_CORNER_RADIUS,
  ONBOARDING_DEMO_VIDEO_ASPECT_RATIO,
} from "@/utils/onboardingDemoLayout";
import { VideoSlide } from "./VideoSlide";
import { PrimaryButton } from "../PrimaryButton";
import { SecondaryButton } from "../SecondaryButton";

const SLIDE_COUNT = ONBOARDING_DEMO_SLIDES.length;
const slideEasing = Easing.out(Easing.cubic);

export function VideoDemoCarousel() {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [videoSlotHeight, setVideoSlotHeight] = useState(0);
  const previousWidthRef = useRef(0);
  const translateX = useSharedValue(0);
  const estimatedVideoSlotHeight = Math.max(
    0,
    screenHeight - insets.top - 66 - 104 - 48 - Math.max(insets.bottom, 24),
  );
  const videoSize = getOnboardingDemoVideoSize({
    screenWidth,
    availableHeight: videoSlotHeight || estimatedVideoSlotHeight,
  });
  const skipButtonWidth = screenWidth < 350 ? 64 : 72;
  const progressButtonWidth = getOnboardingProgressButtonWidth({
    screenWidth,
    buttonCount: SLIDE_COUNT,
    sideButtonWidth: skipButtonWidth,
  });
  const actionRowWidth = Math.max(0, screenWidth - 48);
  const splitActionWidth = Math.max(0, (actionRowWidth - 12) / 2);

  const textOpacity = useSharedValue(1);
  const nextActionWidth = useSharedValue(actionRowWidth);
  const previousActionOpacity = useSharedValue(0);
  const previousActionTranslateX = useSharedValue(-8);

  const currentSlide = ONBOARDING_DEMO_SLIDES[currentIndex];

  const scrollTo = useCallback(
    (index: number) => {
      const clampedIndex = Math.max(0, Math.min(index, SLIDE_COUNT - 1));
      if (clampedIndex === currentIndex) return;

      if (reducedMotion) {
        // Reanimated shared values are the mutable animation state by design.
        // eslint-disable-next-line react-hooks/immutability
        translateX.value = -clampedIndex * videoSize.width;
        // eslint-disable-next-line react-hooks/immutability
        textOpacity.value = 1;
      } else {
        textOpacity.value = withTiming(0, { duration: 100 }, () => {
          translateX.value = withTiming(-clampedIndex * videoSize.width, {
            duration: 350,
            easing: slideEasing,
          });
          textOpacity.value = withTiming(1, { duration: 250 });
        });
      }
      setCurrentIndex(clampedIndex);
    },
    [currentIndex, reducedMotion, videoSize.width, translateX, textOpacity]
  );

  const goToNext = useCallback(() => {
    if (currentIndex === SLIDE_COUNT - 1) {
      router.replace("/auth");
      return;
    }
    scrollTo(currentIndex + 1);
  }, [currentIndex, scrollTo]);

  const goToPrev = useCallback(() => {
    scrollTo(currentIndex - 1);
  }, [currentIndex, scrollTo]);

  const handleSkip = useCallback(() => {
    router.replace("/auth");
  }, []);

  const swipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-18, 18])
        .failOffsetY([-14, 14])
        .onEnd((event) => {
          if (event.translationX < -60 && currentIndex < SLIDE_COUNT - 1) {
            runOnJS(scrollTo)(currentIndex + 1);
          } else if (event.translationX > 60 && currentIndex > 0) {
            runOnJS(scrollTo)(currentIndex - 1);
          }
        }),
    [currentIndex, scrollTo],
  );

  const isLastSlide = currentIndex === SLIDE_COUNT - 1;
  const isFirstSlide = currentIndex === 0;

  useEffect(() => {
    const duration = reducedMotion ? 0 : 240;
    nextActionWidth.value = withTiming(isFirstSlide ? actionRowWidth : splitActionWidth, {
      duration,
      easing: slideEasing,
    });
    previousActionOpacity.value = withTiming(isFirstSlide ? 0 : 1, {
      duration: reducedMotion ? 0 : 180,
    });
    previousActionTranslateX.value = withTiming(isFirstSlide ? -8 : 0, {
      duration: reducedMotion ? 0 : 180,
      easing: slideEasing,
    });
  }, [
    actionRowWidth,
    isFirstSlide,
    nextActionWidth,
    previousActionOpacity,
    previousActionTranslateX,
    reducedMotion,
    splitActionWidth,
  ]);

  const animatedRowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const nextActionAnimatedStyle = useAnimatedStyle(() => ({
    width: nextActionWidth.value,
  }));

  const previousActionAnimatedStyle = useAnimatedStyle(() => ({
    opacity: previousActionOpacity.value,
    transform: [{ translateX: previousActionTranslateX.value }],
  }));

  const animatedTextStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
  }));

  useEffect(() => {
    if (previousWidthRef.current === videoSize.width) return;
    previousWidthRef.current = videoSize.width;
    // Rebase the Reanimated track when the measured video width changes.
    // eslint-disable-next-line react-hooks/immutability
    translateX.value = -currentIndex * videoSize.width;
  }, [currentIndex, videoSize.width, translateX]);

  const handleVideoSlotLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = event.nativeEvent.layout.height;
    setVideoSlotHeight((currentHeight) =>
      Math.abs(currentHeight - nextHeight) < 1 ? currentHeight : nextHeight,
    );
  }, []);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
          <View style={[styles.topBarSide, { width: skipButtonWidth }]} />
          <View
            style={[styles.topBarCenter, { paddingHorizontal: skipButtonWidth + 16 }]}
            pointerEvents="box-none"
          >
            {ONBOARDING_DEMO_SLIDES.map((_, i) => (
              <Dot
                key={`top-dot-${i}`}
                index={i}
                buttonWidth={progressButtonWidth}
                isActive={i === currentIndex}
                isComplete={i < currentIndex}
                onPress={() => scrollTo(i)}
              />
            ))}
          </View>
          <View
            style={[
              styles.topBarSide,
              styles.topBarSideRight,
              { width: skipButtonWidth },
            ]}
          >
            <HeroNativeButton
              variant="ghost"
              onPress={handleSkip}
              feedbackVariant="scale-highlight"
              className="h-11 min-h-[44px] px-4 rounded-full"
              style={{ width: skipButtonWidth }}
              accessibilityLabel="Skip onboarding demos"
              accessibilityRole="button"
            >
              <Text style={styles.skipLabel}>Skip</Text>
            </HeroNativeButton>
          </View>
      </View>

      <View style={styles.videoSlot} onLayout={handleVideoSlotLayout}>
        <View style={[styles.videoContainer, { width: videoSize.width, height: videoSize.height }]}>
          <GestureDetector gesture={swipeGesture}>
            <Animated.View
              style={[
                styles.slidesRow,
                { width: SLIDE_COUNT * videoSize.width },
                animatedRowStyle,
              ]}
            >
              {ONBOARDING_DEMO_SLIDES.map((slide, i) => {
                const isActive = i === currentIndex;
                const shouldMountVideo = i === currentIndex || i === currentIndex + 1;
                const PosterIcon = slide.icon;

                return (
                  <View
                    key={slide.title}
                    style={[styles.slideWrapper, { width: videoSize.width }]}
                  >
                    {shouldMountVideo ? (
                      <VideoSlide
                        reducedMotion={reducedMotion}
                        source={slide.source}
                        isActive={isActive}
                        poster={(
                          <View style={styles.posterContent}>
                            <View style={styles.posterIcon}>
                              <PosterIcon size={42} color="#6EE7B7" strokeWidth={1.8} />
                            </View>
                            <Text style={styles.posterTitle}>{slide.title}</Text>
                          </View>
                        )}
                      />
                    ) : (
                      <View style={styles.slidePlaceholder} />
                    )}
                  </View>
                );
              })}
            </Animated.View>
          </GestureDetector>
        </View>
      </View>

      <Animated.View style={[styles.contentContainer, animatedTextStyle]}>
          <Text style={styles.title}>{currentSlide.title}</Text>
          <Text style={styles.caption}>
            {currentSlide.caption}
          </Text>
      </Animated.View>

      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom, 24) },
        ]}
      >
        <View style={styles.bottomActionArea}>
          <Animated.View
            pointerEvents={isFirstSlide ? "none" : "auto"}
            accessibilityElementsHidden={isFirstSlide}
            importantForAccessibility={isFirstSlide ? "no-hide-descendants" : "auto"}
            style={[
              styles.bottomActionSlot,
              styles.previousActionSlot,
              { width: splitActionWidth },
              previousActionAnimatedStyle,
            ]}
          >
            <SecondaryButton
              onPress={goToPrev}
              disabled={isFirstSlide}
              className="w-full h-12 min-h-[48px] px-3"
              accessibilityLabel="Previous slide"
              accessibilityHint="Go back to the previous introduction step"
            >
              <ChevronLeft size={18} color="#10b981" strokeWidth={2.5} />
              <Text style={styles.navButtonText}>Back</Text>
            </SecondaryButton>
          </Animated.View>

          <Animated.View
            style={[
              styles.bottomActionSlot,
              styles.nextActionSlot,
              nextActionAnimatedStyle,
            ]}
          >
            {isLastSlide ? (
              <PrimaryButton
                onPress={goToNext}
                className="w-full h-12 min-h-[48px]"
                accessibilityRole="button"
                accessibilityLabel="Get Started"
              >
                Get Started
              </PrimaryButton>
            ) : (
              <PrimaryButton
                onPress={goToNext}
                className="w-full h-12 min-h-[48px]"
                accessibilityLabel="Next slide"
                accessibilityHint="Continue to the next introduction step"
              >
                Next
              </PrimaryButton>
            )}
          </Animated.View>
        </View>
      </View>
    </View>
  );
}

function Dot({
  index,
  isActive,
  isComplete,
  onPress,
  buttonWidth,
}: {
  index: number;
  buttonWidth: number;
  isActive: boolean;
  isComplete: boolean;
  onPress: () => void;
}) {
  const progress = useSharedValue(isActive || isComplete ? 1 : 0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const targetProgress = isActive || isComplete ? 1 : 0;
    progress.value = reducedMotion
      ? targetProgress
      : withSpring(targetProgress, { damping: 18, stiffness: 180 });
  }, [isActive, isComplete, progress, reducedMotion]);

  const animatedDotStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: progress.value }],
    opacity: isActive ? 1 : isComplete ? 0.72 : 0,
  }));

  return (
    <HeroNativeButton
      variant="ghost"
      isIconOnly
      onPress={onPress}
      feedbackVariant="scale-highlight"
      className="min-h-11 min-w-0 rounded-full p-0"
      style={[styles.dotButton, { width: buttonWidth }]}
      accessibilityRole="button"
      accessibilityLabel={`Go to introduction step ${index + 1} of ${SLIDE_COUNT}`}
      accessibilityState={{ selected: isActive }}
    >
      <View style={styles.dotTrack}>
        <Animated.View style={[styles.dotFill, animatedDotStyle]} />
      </View>
    </HeroNativeButton>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#050807",
    overflow: "hidden",
  },
  topBar: {
    position: "relative",
    minHeight: 44,
    marginTop: 8,
    marginBottom: 14,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  topBarSide: {
    zIndex: 2,
  },
  topBarSideRight: {
    position: "absolute",
    right: 16,
    top: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "flex-end",
  },
  skipLabel: {
    color: "rgba(255,255,255,0.85)",
    fontFamily: "Figtree-Medium",
    fontSize: 14,
  },
  topBarCenter: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
  },
  videoContainer: {
    aspectRatio: ONBOARDING_DEMO_VIDEO_ASPECT_RATIO,
    overflow: "hidden",
    borderRadius: ONBOARDING_DEMO_VIDEO_CORNER_RADIUS,
    borderCurve: "continuous",
  },
  videoSlot: {
    flex: 1,
    minHeight: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  slidesRow: {
    flexDirection: "row",
    flex: 1,
  },
  slideWrapper: {
    height: "100%",
  },
  slidePlaceholder: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: "#0f172a",
  },
  posterContent: {
    alignItems: "center",
    gap: 12,
  },
  posterIcon: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(16,185,129,0.12)",
    borderWidth: 1,
    borderColor: "rgba(110,231,183,0.22)",
  },
  posterTitle: {
    color: "#F8FAFC",
    fontFamily: "Figtree-Bold",
    fontSize: 18,
  },
  contentContainer: {
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 28,
    paddingTop: 16,
    paddingBottom: 24,
  },
  title: {
    color: "white",
    fontFamily: "Figtree-Bold",
    fontSize: 23,
    textAlign: "center",
  },
  caption: {
    color: "#e2e8f0",
    fontFamily: "Figtree-Regular",
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
  },
  dotTrack: {
    width: 26,
    height: 4,
    borderRadius: 2,
    overflow: "hidden",
    backgroundColor: "rgba(148,163,184,0.35)",
  },
  dotButton: {
    height: 44,
    minWidth: 0,
    padding: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  dotFill: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 2,
    backgroundColor: "#34D399",
    transformOrigin: "left",
  },
  bottomBar: {
    alignItems: "stretch",
    paddingHorizontal: 24,
    minHeight: 48,
  },
  bottomActionArea: {
    position: "relative",
    width: "100%",
    height: 48,
  },
  bottomActionSlot: {
    position: "absolute",
    top: 0,
    bottom: 0,
    justifyContent: "center",
  },
  previousActionSlot: {
    left: 0,
  },
  nextActionSlot: {
    right: 0,
  },
  navButtonText: {
    color: "#e2e8f0",
    fontFamily: "Figtree-SemiBold",
    fontSize: 15,
  },
});
