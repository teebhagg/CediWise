import { CircleHelp } from "lucide-react-native";
import { Pressable } from "@/components/PlatformPressable";

type FeatureIntroButtonProps = {
  title: string;
  onPress: () => void;
};

/** Header control that reopens a feature's "How this works" sheet. */
export function FeatureIntroButton({ title, onPress }: FeatureIntroButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`How ${title} works`}
      style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
      hitSlop={8}
    >
      <CircleHelp size={22} color="#94A3B8" />
    </Pressable>
  );
}
