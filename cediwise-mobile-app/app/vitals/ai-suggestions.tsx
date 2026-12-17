import { AISuggestionsScreen } from "@/components/features/vitals/AISuggestionsScreen";
import type { AppliedAISelections } from "@/components/features/vitals/types";
import { usePendingAISelections } from "@/utils/aiSelections";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect } from "react";
import { SafeAreaView } from "react-native-safe-area-context";

export default function AISuggestionsRoute() {
  const params = useLocalSearchParams<{ monthlyIncomeStr: string }>();
  const router = useRouter();
  const { rawSuggestions, priorityExpenses, updateCurrent } = usePendingAISelections();

  const suggestions = rawSuggestions;
  const monthlyIncome = parseFloat(params.monthlyIncomeStr ?? "");
  const hasData = !!suggestions && !isNaN(monthlyIncome);

  // Suggestions live in memory only, so a deep link or app restart has nothing to show. Send the user back to set up again.
  useEffect(() => {
    if (!hasData) router.replace("/vitals");
  }, [hasData, router]);

  if (!hasData) {
    return <SafeAreaView style={{ flex: 1, backgroundColor: "#000" }} />;
  }

  const handleApply = (selections: AppliedAISelections) => {
    updateCurrent(selections);
    router.back();
  };

  const handleSkip = () => {
    updateCurrent(null);
    router.back();
  };

  const handleBack = () => {
    updateCurrent(null);
    router.back();
  };

  return (
    <AISuggestionsScreen
      suggestions={suggestions}
      monthlyIncome={monthlyIncome}
      priorityExpenses={priorityExpenses}
      onApply={handleApply}
      onSkip={handleSkip}
      onBack={handleBack}
    />
  );
}
