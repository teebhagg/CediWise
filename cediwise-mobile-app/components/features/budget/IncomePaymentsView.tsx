import { Banknote, ChevronRight, Wallet } from "lucide-react-native";
import moment from "moment";
import { Text, View } from "react-native";

import { Card } from "@/components/Card";
import { Kwadwo } from "@/components/mascot/Kwadwo";
import { Pressable } from "@/components/PlatformPressable";
import type { IncomePayment } from "@/stores/incomePaymentsStore";
import type { VariableMonth } from "@/utils/cycleIncome";
import { cedis } from "@/utils/moneyProjects/format";
import { IncomeSummaryCard } from "./IncomeSummaryCard";

export type IncomeMonth = VariableMonth & { startDate: string; endDate: string };

type Props = {
  months: IncomeMonth[];
  current: IncomeMonth;
  payments: IncomePayment[];
  taxThisYear: number;
  year: string;
  notice: string | null;
  ready: boolean;
  onAskLeft: () => void;
  onAskBudget: () => void;
  onAdd: () => void;
  onOpen: (payment: IncomePayment) => void;
};

const range = (month: IncomeMonth) => `${moment(month.startDate).format("D MMM")} to ${moment(month.endDate).format("D MMM YYYY")}`;

/** Income for people whose pay varies: what has come in, how long it lasts, and each payment. */
export function IncomePaymentsView({ months, current, payments, taxThisYear, year, notice, ready, onAdd, onOpen, onAskLeft, onAskBudget }: Props) {
  const groups = [...months]
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .map((month) => ({
      month,
      items: payments.filter((payment) => payment.receivedOn >= month.startDate && payment.receivedOn <= month.endDate),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <View className="gap-4">
      {notice ? (
        <Text accessibilityLiveRegion="polite" className="text-amber-300 text-sm">{notice}</Text>
      ) : null}

      <IncomeSummaryCard current={current} ready={ready} onAdd={onAdd} onConfirmLeft={onAskLeft} />

      <Card padding="sm">
        <Pressable accessibilityRole="button" onPress={onAskLeft} className="min-h-[48px] justify-center">
          <Text className="text-white text-base font-medium">Correct what you have left</Text>
          <Text className="text-slate-300 text-sm mt-0.5">If {cedis(Math.max(0, current.leftNow))} doesn’t match your money</Text>
        </Pressable>
        <View className="h-px bg-white/10 my-2" />
        <Pressable accessibilityRole="button" onPress={onAskBudget} className="min-h-[48px] justify-center">
          <Text className="text-white text-base font-medium">Use more this month</Text>
          <Text className="text-slate-300 text-sm mt-0.5">This month’s budget is {cedis(current.planIncome)}</Text>
        </Pressable>
      </Card>

      {taxThisYear > 0 ? (
        <Card className="gap-1">
          <Text className="text-white text-base font-semibold">{cedis(taxThisYear)} tax held back in {year}</Text>
          <Text className="text-slate-300 text-sm">
            This may not be all the tax you owe. Check with GRA or a tax adviser, and ask each client for a withholding certificate.
          </Text>
        </Card>
      ) : null}

      {groups.map(({ month, items }) => (
        <View key={month.cycleId} className="gap-3">
          <Text accessibilityRole="header" className="text-slate-300 text-sm font-semibold">{range(month)}</Text>
          {items.map((payment) => {
            const opening = payment.kind === "opening";
            const title = opening ? "Starting money" : payment.payer ?? "Payment";
            const date = moment(payment.receivedOn).format("D MMMM");
            const Icon = opening ? Wallet : Banknote;
            return (
              <Card key={payment.id} padding="sm">
                <Pressable
                  className="flex-row items-center gap-3 min-h-[48px]"
                  onPress={() => onOpen(payment)}
                  accessibilityRole="button"
                  accessibilityLabel={`${title}, ${cedis(payment.amountReceived)}, ${date}. Edit`}
                >
                  <View className="w-11 h-11 rounded-full bg-emerald-500/10 items-center justify-center">
                    <Icon size={20} color="#34D399" />
                  </View>
                  <View className="flex-1 min-w-0">
                    <Text className="text-white text-base font-medium" numberOfLines={2}>{title}</Text>
                    <Text className="text-slate-300 text-sm mt-0.5">
                      {date}{payment.taxWithheld ? `, ${cedis(payment.taxWithheld)} tax held back` : ""}
                    </Text>
                  </View>
                  <Text className="text-white text-base font-semibold">{cedis(payment.amountReceived)}</Text>
                  <ChevronRight size={18} color="#94A3B8" />
                </Pressable>
              </Card>
            );
          })}
        </View>
      ))}

      {ready && groups.length === 0 ? (
        <Card className="items-center gap-3">
          <Kwadwo mood="resting" size={112} />
          <Text className="text-white text-base font-semibold">No payments yet</Text>
          <Text className="text-slate-300 text-sm text-center">
            Add each payment when it arrives. Your budget only uses money you’ve received.
          </Text>
        </Card>
      ) : null}
    </View>
  );
}
