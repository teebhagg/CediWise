import { formatCurrency } from "@/utils/formatCurrency";
import { Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { X } from "lucide-react-native";
import { Card } from "@/components/Card";

type Props = {
  unassigned: number;
  takeHome: number;
  onAssignToSavings: () => void;
  onDismiss: () => void;
};

export function BudgetUnassignedNudge({
  unassigned,
  takeHome,
  onAssignToSavings,
  onDismiss,
}: Props) {
  const pct = takeHome > 0 ? (unassigned / takeHome) * 100 : 0;
  if (pct <= 10) return null;

  return (
    <Card tone="info" padding="sm" className="flex-row items-start gap-3">
      <View className="flex-1">
        <Text className="text-sky-100 text-sm leading-5">
          You have ₵{formatCurrency(unassigned)} unassigned ({Math.round(pct)}%
          of take-home). Consider assigning it to Savings.
        </Text>
        <Pressable onPress={onAssignToSavings} className="mt-2">
          <Text className="text-sky-300 text-sm font-semibold">
            Assign to Savings
          </Text>
        </Pressable>
      </View>
      <Pressable onPress={onDismiss} hitSlop={8} accessibilityLabel="Dismiss">
        <X size={18} color="#7DD3FC" />
      </Pressable>
    </Card>
  );
}
