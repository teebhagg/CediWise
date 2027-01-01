import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { Kwadwo } from "@/components/mascot/Kwadwo";
import type { FeatureIntro } from "@/constants/featureIntros";
import { useEffect } from "react";
import { Text, View } from "react-native";

type FeatureIntroSheetProps = {
  intro: FeatureIntro;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Bottom sheet that explains what a screen is for and how to use it. */
export function FeatureIntroSheet({ intro, isOpen, onOpenChange }: FeatureIntroSheetProps) {
  // Screens render this only once loaded, so reaching here means the user can see it.
  useEffect(() => {
    if (isOpen) onOpenChange(true);
  }, [isOpen, onOpenChange]);

  return (
    <CustomBottomSheet
      title={intro.title}
      description="How this works"
      isOpen={isOpen}
      onOpenChange={onOpenChange}
    >
      <View style={{ gap: 14, paddingBottom: 8 }} accessibilityLabel={`${intro.title} guide`}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ marginLeft: -6 }}>
            <Kwadwo size={64} />
          </View>
          <Text style={{ flex: 1, color: "#E2E8F0", fontSize: 16, lineHeight: 23 }}>{intro.what}</Text>
        </View>
        {intro.steps.map((step, index) => (
          <View key={step} style={{ flexDirection: "row", gap: 12 }}>
            <Text style={{ color: "#34D399", fontWeight: "700", fontSize: 15 }}>{index + 1}.</Text>
            <Text style={{ flex: 1, color: "#CBD5E1", fontSize: 15, lineHeight: 21 }}>{step}</Text>
          </View>
        ))}
        <Text style={{ color: "#94A3B8", fontSize: 13, lineHeight: 19 }}>{intro.note}</Text>
      </View>
    </CustomBottomSheet>
  );
}
