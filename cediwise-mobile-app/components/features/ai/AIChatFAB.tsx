import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Kwadwo } from "@/components/mascot/Kwadwo";

export interface AIChatFABProps {
  /** When remaining is low (e.g. ≤2), surface a badge. */
  remaining: number | null;
  disabled?: boolean;
  /** Fires before measuring / starting the expand transition (analytics, etc.). */
  onBeforeExpand?: () => void;
  targetRoute?: string;
}

export function AIChatFAB({
  remaining,
  disabled,
  onBeforeExpand,
  targetRoute = "/budget/ai-chat",
}: AIChatFABProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const badge = typeof remaining === "number" && remaining <= 2;
  const shellRef = useRef<React.ComponentRef<typeof View>>(null);
  const layoutRef = useRef({ w: 60, h: 60 });

  const onFabLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    layoutRef.current = { w: width, h: height };
  }, []);

  const triggerExpand = useCallback(() => {
    if (disabled) return;
    onBeforeExpand?.();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    router.navigate(targetRoute as any);
  }, [disabled, onBeforeExpand, router, targetRoute]);

  return (
    <View
      pointerEvents="box-none"
      className="absolute right-5 z-20"
      style={{ bottom: Math.max(insets.bottom, 10) + (Platform.OS === "ios" ? 56 : 72) }}>
      <View
        ref={shellRef}
        collapsable={false}
        onLayout={onFabLayout}
        className="h-[60px] w-[60px] overflow-visible">
        <Pressable
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Ask Kwadwo, CediWise AI"
          onPress={triggerExpand}
          style={{ borderRadius: 21, borderCurve: "continuous" }}
          className={`flex-1 bg-slate-950 shadow-lg shadow-black/50 ${disabled ? "opacity-40" : "active:opacity-90"
            }`}>
          {/* He is the button: his body fills it, and the dark edge lifts him off green cards. */}
          <View pointerEvents="none" style={{ position: "absolute", left: -7, top: -10.6 }}>
            <Kwadwo size={74} interactive={false} />
          </View>
        </Pressable>
        {badge ? (
          <View
            pointerEvents="none"
            className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 border border-black items-center justify-center">
            <Text className="text-white text-[9px] font-bold">{remaining}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
