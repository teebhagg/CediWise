import { useRouter } from 'expo-router';
import { ButtonText } from '@/components/ButtonText';
import { memo } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Text, View } from 'react-native';
import { Pressable } from "@/components/PlatformPressable";
import Animated from 'react-native-reanimated';

import { formatCurrency } from '../../../utils/formatCurrency';
import { Card } from '../../Card';
import { ProgressBar } from '../budget/ProgressBar';
import type { BudgetTotals } from './types';

export interface BudgetSnapshotSectionProps {
  budgetTotals: BudgetTotals;
  animatedStyle?: StyleProp<ViewStyle>;
}

const AnimatedView = Animated.createAnimatedComponent(View);

function BudgetSnapshotSectionInner({
  budgetTotals,
  animatedStyle,
}: BudgetSnapshotSectionProps) {
  const router = useRouter();
  const exact = budgetTotals.spentTotal !== null;

  const needsRatio =
    exact && budgetTotals.needsLimit > 0 && budgetTotals.spentByBucket.needs != null ? budgetTotals.spentByBucket.needs / budgetTotals.needsLimit : 0;
  const wantsRatio =
    exact && budgetTotals.wantsLimit > 0 && budgetTotals.spentByBucket.wants != null ? budgetTotals.spentByBucket.wants / budgetTotals.wantsLimit : 0;
  const savingsRatio =
    exact && budgetTotals.savingsLimit > 0 && budgetTotals.spentByBucket.savings != null
      ? budgetTotals.spentByBucket.savings / budgetTotals.savingsLimit
      : 0;

  return (
    <AnimatedView style={animatedStyle} className="gap-3">
      <Card>
        <View className="flex-row items-center justify-between mb-2">
          <View className="flex-1">
            <Text className="text-white text-lg font-semibold">Budget Snapshot</Text>
            <Text className="text-slate-400 text-xs mt-1">
              Net income: ₵{formatCurrency(budgetTotals.monthlyNetIncome)}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/budget')}
            className="px-3 py-2 rounded-full bg-emerald-600/10 border border-emerald-500/30 min-h-[44px] justify-center"
          >
            <ButtonText className="text-emerald-400 text-xs">Open</ButtonText>
          </Pressable>
        </View>

        <View className="gap-3 mt-2.5">
          <View>
            <View className="flex-row justify-between">
              <Text className="text-slate-200 font-medium">Needs</Text>
              <Text className="text-slate-400 font-medium">
                {budgetTotals.spentByBucket.needs == null ? "—" : `₵${formatCurrency(budgetTotals.spentByBucket.needs)}`} / ₵
                {formatCurrency(budgetTotals.needsLimit)}
              </Text>
            </View>
            <View className="mt-2">
              {exact && <ProgressBar value={needsRatio} />}
            </View>
          </View>

          <View>
            <View className="flex-row justify-between">
              <Text className="text-slate-200 font-medium">Wants</Text>
              <Text className="text-slate-400 font-medium">
                {budgetTotals.spentByBucket.wants == null ? "—" : `₵${formatCurrency(budgetTotals.spentByBucket.wants)}`} / ₵
                {formatCurrency(budgetTotals.wantsLimit)}
              </Text>
            </View>
            <View className="mt-2">
              {exact && <ProgressBar value={wantsRatio} />}
            </View>
          </View>

          <View>
            <View className="flex-row justify-between">
              <Text className="text-slate-200 font-medium">Savings</Text>
              <Text className="text-slate-400 font-medium">
                {budgetTotals.spentByBucket.savings == null ? "—" : `₵${formatCurrency(budgetTotals.spentByBucket.savings)}`} / ₵
                {formatCurrency(budgetTotals.savingsLimit)}
              </Text>
            </View>
            <View className="mt-2">
              {exact && <ProgressBar value={savingsRatio} />}
            </View>
          </View>
        </View>
      </Card>

      <Card>
        <View className="flex-row justify-between items-center gap-3">
          <View className="flex-1">
            <Text className="text-slate-200 font-medium text-sm">Unspent this month</Text>
            <Text className="text-slate-500 text-xs mt-1">
              {exact ? "Rolls into Savings automatically at the end of the cycle." : "Unavailable while spending history refreshes."}
            </Text>
          </View>
          <Text className="text-emerald-500 font-bold text-lg">{budgetTotals.unspentThisMonth == null ? "—" : `₵${formatCurrency(budgetTotals.unspentThisMonth)}`}</Text>
        </View>
      </Card>
    </AnimatedView>
  );
}

export const BudgetSnapshotSection = memo(BudgetSnapshotSectionInner);
