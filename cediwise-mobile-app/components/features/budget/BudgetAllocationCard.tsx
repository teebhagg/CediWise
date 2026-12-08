import { Text, View } from 'react-native';
import { formatCurrency } from '../../../utils/formatCurrency';
import { Card } from '../../Card';
import { ProgressBar } from './ProgressBar';

interface BucketTotals {
  monthlyNetIncome: number;
  spentByBucket: { needs: number | null; wants: number | null; savings: number | null };
  needsLimit: number;
  wantsLimit: number;
  savingsLimit: number;
  spentTotal: number | null;
  unspentThisMonth: number | null;
}

interface BudgetAllocationCardProps {
  visible: boolean;
  allocationTitle: string;
  totals: BucketTotals | null;
}

export function BudgetAllocationCard({
  visible,
  allocationTitle,
  totals,
}: BudgetAllocationCardProps) {
  if (!visible || !totals) return null;
  const exact = totals.spentTotal !== null;

  return (
    <Card>
      <Text className="text-white text-lg font-semibold">{allocationTitle}</Text>
      <Text className="text-muted-foreground text-sm mt-1">
        Monthly net income: ₵{formatCurrency(totals.monthlyNetIncome)}
      </Text>
      {!exact && <Text className="text-amber-300 text-xs mt-2">Spending totals unavailable while history refreshes.</Text>}

      <View className="mt-3.5 gap-3.5">
        <View>
          <View className="flex-row justify-between">
            <Text className="text-slate-200 font-medium">Needs</Text>
            <Text className="text-slate-400 font-medium">
              {totals.spentByBucket.needs == null ? "—" : `₵${formatCurrency(totals.spentByBucket.needs)}`} / ₵{formatCurrency(totals.needsLimit)}
            </Text>
          </View>
          <View className="mt-2">
            <ProgressBar
              value={exact && totals.spentByBucket.needs != null && totals.needsLimit > 0 ? totals.spentByBucket.needs / totals.needsLimit : 0}
            />
          </View>
        </View>

        <View>
          <View className="flex-row justify-between">
            <Text className="text-slate-200 font-medium">Wants</Text>
            <Text className="text-slate-400 font-medium">
              {totals.spentByBucket.wants == null ? "—" : `₵${formatCurrency(totals.spentByBucket.wants)}`} / ₵{formatCurrency(totals.wantsLimit)}
            </Text>
          </View>
          <View className="mt-2">
            <ProgressBar
              value={exact && totals.spentByBucket.wants != null && totals.wantsLimit > 0 ? totals.spentByBucket.wants / totals.wantsLimit : 0}
            />
          </View>
        </View>

        <View>
          <View className="flex-row justify-between">
            <Text className="text-slate-200 font-medium">Savings</Text>
            <Text className="text-slate-400 font-medium">
              {totals.spentByBucket.savings == null ? "—" : `₵${formatCurrency(totals.spentByBucket.savings)}`} / ₵
              {formatCurrency(totals.savingsLimit)}
            </Text>
          </View>
          <View className="mt-2">
            <ProgressBar
              value={
                exact && totals.spentByBucket.savings != null && totals.savingsLimit > 0 ? totals.spentByBucket.savings / totals.savingsLimit : 0
              }
            />
          </View>
        </View>
      </View>

      <View className="mt-3 pt-3 border-t border-slate-400/20 flex-row justify-between items-center">
        <Text className="text-slate-400 text-sm font-medium">Unspent this month</Text>
        <Text className="text-emerald-400 font-bold text-base">
          {totals.unspentThisMonth == null ? "—" : `₵${formatCurrency(totals.unspentThisMonth)}`}
        </Text>
      </View>
    </Card>
  );
}
