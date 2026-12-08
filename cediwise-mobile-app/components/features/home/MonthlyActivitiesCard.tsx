import { Button } from '@/components/PlatformButton';
import { ChevronRight } from 'lucide-react-native';
import { memo } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Text, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';

import type { BudgetState, BudgetTransaction } from '../../../types/budget';
import { formatCurrency } from '../../../utils/formatCurrency';
import { Card } from '../../Card';


export interface MonthlyActivitiesCardProps {
  recentExpenses: BudgetTransaction[];
  budgetState: BudgetState | null;
  onSeeAllPress: () => void;
  animatedStyle?: StyleProp<ViewStyle>;
}

const AnimatedView = Animated.createAnimatedComponent(View);

function MonthlyActivitiesCardInner({
  recentExpenses,
  budgetState,
  onSeeAllPress,
  animatedStyle,
}: MonthlyActivitiesCardProps) {
  const { fontScale } = useWindowDimensions();
  const stackRows = fontScale >= 1.1;
  const topRecent = recentExpenses.slice(0, 3);

  return (
    <AnimatedView style={animatedStyle}>
      <Card>
        <View className="gap-4">
          <View className={stackRows ? "flex-col items-start gap-2" : "flex-row items-center justify-between"}>
            <Text className="text-white text-lg font-semibold">
              Monthly activities
            </Text>
            <Button
              onPress={onSeeAllPress}
              variant="ghost"
              className="flex-row items-center gap-0.5 py-2 px-1 min-h-[44px] justify-center"
              accessibilityRole="button"
              accessibilityLabel="See all expenses"
            >
              <Text className="text-slate-400 text-sm">See all</Text>
              <ChevronRight size={16} color="#94A3B8" />
            </Button>
          </View>

          {topRecent.length === 0 ? (
            <Card padding="sm" className="flex-col items-center justify-center gap-2">
              <Text className="text-slate-400 text-sm text-center">
                New expenses will appear here.
              </Text>
            </Card>
          ) : (
            <View className="gap-3">
              {topRecent.map((t) => {
                const cat = budgetState?.categories.find((c) => c.id === t.categoryId);
                const title = t.debtId ? 'Debt Payment' : (cat?.name ?? 'Uncategorized');
                return (
                  <View
                    key={t.id}
                    className={stackRows ? "flex-col items-start gap-1 py-3 border-b border-white/5 last:border-b-0" : "flex-row justify-between items-center py-2 border-b border-white/5 last:border-b-0"}
                  >
                    <Text className="text-slate-200 text-sm" numberOfLines={stackRows ? 2 : 1}>
                      {title}
                    </Text>
                    <Text className="text-red-300 text-sm font-medium">
                      -₵{formatCurrency(t.amount)}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </Card>
    </AnimatedView>
  );
}

export const MonthlyActivitiesCard = memo(MonthlyActivitiesCardInner);
