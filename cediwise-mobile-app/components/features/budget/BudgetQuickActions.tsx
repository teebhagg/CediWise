import { FeatureLockSheet } from '@/components/FeatureLockSheet';
import { ButtonText } from '@/components/ButtonText';
import { useTierContext } from '@/contexts/TierContext';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { LayoutGrid, Lightbulb, Lock, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Pressable } from "@/components/PlatformPressable";

export interface BudgetQuickActionsProps {
  visible: boolean;
  onLogExpense: () => void;
  disabledLogExpense?: boolean;
}

export function BudgetQuickActions({
  visible,
  onLogExpense: _onLogExpense,
  disabledLogExpense: _disabledLogExpense,
}: BudgetQuickActionsProps) {
  const router = useRouter();
  const { canAccessBudget } = useTierContext();
  const [showInsightsLock, setShowInsightsLock] = useState(false);

  if (!visible) return null;

  const handlePress = (action: () => void) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    action();
  };

  const handleInsightsPress = () => {
    if (!canAccessBudget) {
      setShowInsightsLock(true);
      return;
    }
    router.push('/budget/insights');
  };

  return (
    <>
      <View className="gap-3">
        <View className="flex-row gap-2">
          <Pressable
            onPress={() => handlePress(() => router.push('/budget/categories'))}
            accessibilityRole="button"
            accessibilityLabel="View categories"
            accessibilityHint="Open budget category limits and spending"
            className="flex-1 min-h-[48px] flex-row items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-500/15 border border-slate-400/25 active:bg-slate-500/25"
          >
            <LayoutGrid size={16} color="#94A3B8" />
            <ButtonText numberOfLines={1} maxFontSizeMultiplier={1.1} className="text-slate-200 text-sm">Categories</ButtonText>
          </Pressable>
          <Pressable
            onPress={() => handlePress(() => router.push('/budget/income'))}
            accessibilityRole="button"
            accessibilityLabel="Manage income"
            accessibilityHint="Edit income sources and paycheck details"
            className="flex-1 min-h-[48px] flex-row items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-500/15 border border-slate-400/25 active:bg-slate-500/25"
          >
            <Wallet size={16} color="#94A3B8" />
            <ButtonText numberOfLines={1} maxFontSizeMultiplier={1.1} className="text-slate-200 text-sm">Income</ButtonText>
          </Pressable>
          <Pressable
            onPress={() => handlePress(handleInsightsPress)}
            accessibilityRole="button"
            accessibilityLabel="View insights"
            accessibilityHint={
              canAccessBudget
                ? 'Open charts and spending breakdown'
                : 'Opens upgrade options; charts require Smart Budget'
            }
            className={`flex-1 min-h-[48px] flex-row items-center justify-center gap-2 py-2.5 rounded-xl border active:opacity-70 ${
              !canAccessBudget
                ? 'bg-slate-500/10 border-slate-400/15 opacity-50'
                : 'bg-slate-500/15 border-slate-400/25'
            }`}
          >
            {!canAccessBudget && <Lock color="#6B7280" size={12} />}
            <Lightbulb size={16} color={!canAccessBudget ? '#4B5563' : '#94A3B8'} />
            <ButtonText numberOfLines={1} maxFontSizeMultiplier={1.1} className={`text-sm ${!canAccessBudget ? 'text-slate-500' : 'text-slate-200'}`}>
              Insights
            </ButtonText>
          </Pressable>
        </View>
      </View>

      <FeatureLockSheet
        isOpen={showInsightsLock}
        onOpenChange={setShowInsightsLock}
        featureName="Insights & Charts"
        featureDescription="See spending trends, category breakdowns, and interactive charts to understand where your money goes."
        tierRequired="budget"
        highlights={[
          'Bar charts for category spending',
          'Trend analysis over time',
          'Smart insights on spending habits',
        ]}
      />
    </>
  );
}
