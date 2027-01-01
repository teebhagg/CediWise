import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import {
  BudgetBuilder, CashFlowCalculator, LoanCalculator, PayeCalculator, SavingsGoalPlanner,
} from "@/components/features/literacy/calculators/BasicCalculators";
import { TbillCalculator } from "@/components/features/literacy/calculators/TbillCalculator";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { useLocalSearchParams } from "expo-router";
import type { ComponentType } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const CALCULATORS: Record<string, ComponentType | undefined> = {
  "budget-builder-v1": BudgetBuilder,
  "paye-ssnit-v1": PayeCalculator,
  "savings-goal-v1": SavingsGoalPlanner,
  "loan-amortization-v1": LoanCalculator,
  "tbill-simulator-v1": TbillCalculator,
  "cash-flow-v1": CashFlowCalculator,
};

export default function CalculatorRoute() {
  const { calcId } = useLocalSearchParams<{ calcId: string }>();
  const insets = useSafeAreaInsets();
  const Calculator = CALCULATORS[calcId];
  if (Calculator) return <Calculator />;
  return (
    <View className="flex-1 bg-black px-5">
      <StandardHeader title="Calculator" leading={<BackButton />} centered />
      <Text style={[projectStyles.body, { paddingTop: getStandardHeaderBodyOffsetTop(insets.top) }]}>This calculator is not available. Go back and choose another one.</Text>
    </View>
  );
}
