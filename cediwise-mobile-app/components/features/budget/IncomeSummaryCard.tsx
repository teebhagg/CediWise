import moment from "moment";
import { Text, View } from "react-native";

import { ButtonText } from "@/components/ButtonText";
import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import type { IncomePayment } from "@/stores/incomePaymentsStore";
import type { VariableMonth } from "@/utils/cycleIncome";
import { coverMessage, fundingMessage } from "@/utils/incomePayments";
import { cedis } from "@/utils/moneyProjects/format";

type Props = {
  current: VariableMonth;
  /** False while payments are still loading, so a zero is never shown as the truth. */
  ready: boolean;
  /** Left out on the Income screen, which lists every payment below. */
  lastPayment?: IncomePayment | null;
  onSeeIncome?: () => void;
  onAdd: () => void;
  onConfirmLeft?: () => void;
};

/** Pay that varies, at a glance: what came in, how much of the budget it covers, and for how long. */
export function IncomeSummaryCard({ current, ready, lastPayment, onSeeIncome, onAdd, onConfirmLeft }: Props) {
  const empty = current.available === 0 && current.used === 0;
  return (
    <Card className="gap-4 border-emerald-500/20">
      {!ready ? (
        <Text accessibilityLiveRegion="polite" className="text-slate-300 text-sm">Loading your payments…</Text>
      ) : empty ? (
        <View className="gap-1">
          <Text className="text-white text-lg font-semibold">Add your first payment</Text>
          <Text className="text-slate-300 text-sm">
            Your {cedis(current.planIncome)} budget fills up as money comes in. You can still log expenses.
          </Text>
        </View>
      ) : (
        <View className="gap-2">
          <Text className="text-slate-300 text-sm">Received this month</Text>
          <Text className="text-white text-4xl font-bold" numberOfLines={1} adjustsFontSizeToFit>{cedis(current.received)}</Text>
          {current.carriedIn > 0 ? (
            <Text className="text-slate-300 text-sm">Plus {cedis(current.carriedIn)} carried into this month</Text>
          ) : null}
          <Text className="text-slate-300 text-sm">{fundingMessage(current)}</Text>
          <Text className={`${current.leftNow > 0 ? "text-emerald-300" : "text-amber-300"} text-base font-semibold`}>{coverMessage(current)}</Text>
        </View>
      )}

      {ready && current.carriedInUnconfirmed ? (
        <View className="gap-1">
          <Text className="text-amber-200 text-sm">
            You logged no expenses last month, so {cedis(current.carriedIn)} carried over may be too much.
          </Text>
          {onConfirmLeft ? (
            <Pressable accessibilityRole="button" onPress={onConfirmLeft} className="min-h-[44px] justify-center self-start">
              <ButtonText className="text-emerald-400 text-sm">Say how much you have left</ButtonText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <PrimaryButton onPress={onAdd}>Add payment</PrimaryButton>

      {ready && lastPayment ? (
        <Text className="text-slate-300 text-sm">
          Last payment: {cedis(lastPayment.amountReceived)}{lastPayment.payer ? ` from ${lastPayment.payer}` : ""} on {moment(lastPayment.receivedOn).format("D MMMM")}
        </Text>
      ) : null}
      {onSeeIncome ? (
        <Pressable accessibilityRole="button" onPress={onSeeIncome} className="min-h-[44px] justify-center self-start">
          <ButtonText className="text-emerald-400 text-sm">See all income</ButtonText>
        </Pressable>
      ) : null}
    </Card>
  );
}
