import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useEffect } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DoodleBackdrop } from "../components/launch/DoodleBackdrop";
import { PrimaryButton } from "../components/PrimaryButton";
import { getOnboardingWelcomeHeroHeight } from "../utils/onboardingWelcomeLayout";

const HERO_IMAGE = require("../assets/images/onboarding-hero.jpg");

export default function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { height: screenHeight, fontScale } = useWindowDimensions();
  const heroHeight = getOnboardingWelcomeHeroHeight({ screenHeight, fontScale });
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(20);

  useEffect(() => {
    opacity.value = withDelay(100, withTiming(1, { duration: 600 }));
    translateY.value = withDelay(100, withTiming(0, { duration: 600 }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- mount-only entrance; Reanimated shared values

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <View style={{ flex: 1, backgroundColor: "black" }}>
      <DoodleBackdrop />
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(0,0,0,0.8)", "transparent"]}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: insets.top + 30,
          zIndex: 10,
        }}
      />

      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
      <View style={{ paddingTop: Math.max(insets.top, 16) }} />
      {/* Hero Image Section */}
      <View style={{ height: heroHeight }}>
        <Image
          source={HERO_IMAGE}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
        />
        {/* Blend the photo into the wallpaper below it. */}
        <LinearGradient
          pointerEvents="none"
          colors={["transparent", "#000"]}
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 96 }}
        />
      </View>

      {/* Content Section with Responsive Typography */}
      <View
        style={{
          flex: 1,
          paddingBottom: Math.max(insets.bottom, 16),
          backgroundColor: "transparent",
        }}>
        <Animated.View style={[{ flex: 1 }, animatedStyle]}>
          <View className="flex-1 justify-between p-8 border-white/5">
            <View>
              <View className="flex-row flex-wrap gap-2">
                <Text
                  className="text-white font-medium"
                  style={{ fontSize: 24, lineHeight: 32 }}>
                  Master Your Cedi
                </Text>
              </View>
              <View className="flex-row flex-wrap gap-2">
                <Text
                  className="text-white font-bold"
                  style={{ fontSize: 40, lineHeight: 48 }}>
                  with
                </Text>
                <Text
                  className="text-emerald-500 font-bold"
                  style={{
                    fontFamily: "Figtree-Bold",
                    fontSize: 40,
                    lineHeight: 48,
                  }}>
                  CediWise
                </Text>
              </View>

              <Text
                className="text-slate-300 mt-2"
                style={{
                  fontFamily: "Figtree-Regular",
                  fontSize: 17,
                  lineHeight: 26,
                }}>
                Budget your pay, check your tax and learn to manage money,
                built for Ghana.
              </Text>
            </View>

            <View className="gap-2">
              <PrimaryButton
                onPress={() => router.replace("/onboarding-demos")}
                className="w-full h-14">
                Get Started
              </PrimaryButton>

            </View>
          </View>
        </Animated.View>
      </View>
      </ScrollView>
    </View>
  );
}
