import { useMemo, useState } from "react";
import { Text, View } from "react-native";

import { AppTextField } from "@/components/AppTextField";
import { Card } from "@/components/Card";
import type { Debt } from "@/types/budget";
import { compareDebtStrategies, type StrategyResult } from "@/utils/debtStrategy";
import { formatCurrency } from "@/utils/formatCurrency";

function Row({ title, hint, result }: { title: string; hint: string; result: StrategyResult | null }) {
  return (
    <View className="gap-1">
      <Text className="font-semibold text-white">{title}</Text>
      <Text className="text-sm text-slate-400">{hint}</Text>
      <Text className="text-sm text-slate-200">
        {result
          ? `${result.months} months · about ₵${formatCurrency(result.interest)} interest · start with ${result.firstTarget}`
          : "These payments do not clear the debts within 50 years."}
      </Text>
    </View>
  );
}

export function StrategyCompareCard({ debts }: { debts: Debt[] }) {
  const [extra, setExtra] = useState("");
  const result = useMemo(
    () => compareDebtStrategies(debts, Number(extra.replace(/,/g, "")) || 0),
    [debts, extra],
  );
  return (
    <Card className="gap-3">
      <Text accessibilityRole="header" className="text-base font-semibold text-white">Compare payoff order</Text>
      {result.compared.length > 0 ? (
        <>
          <AppTextField label="Extra each month (GHS)" placeholder="0.00" keyboardType="decimal-pad" value={extra} onChangeText={setExtra} />
          <Row title="Snowball" hint="Smallest balance first" result={result.snowball} />
          <Row title="Avalanche" hint="Highest interest rate first" result={result.avalanche} />
          {result.cheaper ? (
            <Text className="text-sm text-emerald-300">
              {result.cheaper === "same" ? "Both cost about the same here." : `${result.cheaper === "avalanche" ? "Avalanche" : "Snowball"} costs less interest here.`}
            </Text>
          ) : null}
        </>
      ) : null}
      {result.excluded.length > 0 ? (
        <Text className="text-sm text-amber-200">
          Not enough information to rank: {result.excluded.join(", ")}. A comparison needs a reducing-balance loan, its rate and a monthly payment.
        </Text>
      ) : null}
      <Text className="text-xs text-slate-400">
        A preview only; nothing changes. Interest is estimated monthly on the balance, without fees or penalties. Check your lender's terms.
      </Text>
    </Card>
  );
}
