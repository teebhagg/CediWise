import { Stack } from "expo-router";
import { FeatureErrorBoundary } from "@/components/FeatureErrorBoundary";
import { Platform } from "react-native";

import { isIOS26OrLater } from "@/components/header/IOSHeaderButton";
import { Text } from "react-native";
import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";

/**
 * Native stack for one tab's screen. On iOS 26 it draws the UIKit large title and native
 * header items (the screen's ExpandedHeader sets them with `nativeTabTitle`). Elsewhere
 * the tab keeps its custom header.
 */
export function NativeTabStack() {
  const nativeHeader = Platform.OS === "ios" && isIOS26OrLater();
  return (
    <FeatureErrorBoundary
      feature="tabs"
      title="This screen is unavailable"
      description="Your data is safe. Try again or go back.">
    <Stack
      screenOptions={{
        headerShown: nativeHeader,
        headerTransparent: true,
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerTintColor: "#F8FAFC",
        headerLargeTitleStyle: { color: "#F8FAFC" },
        headerTitleStyle: { color: "#F8FAFC" },
      }}>
      {/* Only the tab's root has a large title; screens pushed inside the tab keep a compact bar. */}
      <Stack.Screen name="index" options={{ headerLargeTitle: true }} />
    </Stack>
    </FeatureErrorBoundary>
  );
}

/**
 * UIKit's large title has no subtitle line, so the expanded subtitle is drawn as the first
 * row of the screen's scroll content. It scrolls away with the content, as the subtitle did.
 */
export function NativeLargeTitleSubtitle({ text }: { text?: string }) {
  if (!text || !usesIOS26NativeHeader()) return null;
  return (
    <Text style={{ color: "#94A3B8", fontSize: 14, marginBottom: 16, marginTop: -4 }}>
      {text}
    </Text>
  );
}
