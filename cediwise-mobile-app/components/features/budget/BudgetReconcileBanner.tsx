import { getReconcileBannerMessage } from "@/utils/budgetReconcileBanner";
import type { BudgetPlanValidationResult } from "@/utils/budgetPlanValidation";
import { X } from "lucide-react-native";
import { Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { Card } from "@/components/Card";

type Props = {
  validation: BudgetPlanValidationResult;
  onFix: () => void;
  onDismiss: () => void;
};

export function BudgetReconcileBanner({ validation, onFix, onDismiss }: Props) {
  const message = getReconcileBannerMessage(validation);

  return (
    <Card tone="warning" padding="sm" className="flex-row items-start gap-3">
      <Pressable onPress={onFix} className="flex-1" accessibilityRole="button">
        {/* The Android button lays children in a row; the View keeps them stacked. */}
        <View>
          <Text className="text-amber-200 text-sm font-medium leading-5">
            {message}
          </Text>
          <Text className="text-amber-300/80 text-xs mt-1 font-medium">
            Fix now
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={onDismiss}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Dismiss banner"
      >
        <X size={18} color="#FCD34D" />
      </Pressable>
    </Card>
  );
}
