import { ButtonText } from "@/components/ButtonText";
import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { LEARNING_PATHS } from "@/constants/learningPaths";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { ChevronRight, Compass } from "lucide-react-native";
import { View } from "react-native";

const EMERALD = "#10B981";

/** Single entry point on the Learn tab to the learning paths screen. */
export function LearningPathsButton() {
  return (
    <Pressable
      className="w-full"
      accessibilityRole="button"
      accessibilityLabel="Choose a learning path"
      hitSlop={8}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        router.push("/literacy/paths");
      }}
    >
      <Card tone="accent" padding="sm" className="flex-row items-center justify-between">
        <View className="flex-1 flex-row items-center gap-3">
          <Compass size={20} color={EMERALD} />
          <View className="flex-1 gap-0.5">
            <ButtonText className="text-[15px] text-slate-100" style={{ fontFamily: "Figtree-Bold" }}>
              Choose a learning path
            </ButtonText>
            <ButtonText className="text-xs text-slate-400" style={{ fontFamily: "Figtree-Regular" }}>
              {LEARNING_PATHS.length} optional guides
            </ButtonText>
          </View>
        </View>
        <ChevronRight size={18} color={EMERALD} />
      </Card>
    </Pressable>
  );
}
