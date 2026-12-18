import { ButtonText } from "@/components/ButtonText";
import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { ChevronRight, ShieldAlert } from "lucide-react-native";
import { View } from "react-native";

const EMERALD = "#10B981";

/** Entry point on the Learn tab to the scam-spotting game. */
export function ScamGameButton() {
  return (
    <Pressable
      className="w-full"
      accessibilityRole="button"
      accessibilityLabel="Play Real or Scam"
      hitSlop={8}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        router.push("/literacy/real-or-scam");
      }}
    >
      <Card tone="accent" padding="sm" className="flex-row items-center justify-between">
        <View className="flex-1 flex-row items-center gap-3">
          <ShieldAlert size={20} color={EMERALD} />
          <View className="flex-1 gap-0.5">
            <ButtonText className="text-[15px] text-slate-100" style={{ fontFamily: "Figtree-Bold" }}>
              Play: Real or Scam?
            </ButtonText>
            <ButtonText className="text-xs text-slate-400" style={{ fontFamily: "Figtree-Regular" }}>
              Spot the fake message
            </ButtonText>
          </View>
        </View>
        <ChevronRight size={18} color={EMERALD} />
      </Card>
    </Pressable>
  );
}
