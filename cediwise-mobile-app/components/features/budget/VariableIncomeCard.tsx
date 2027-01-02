import { useRouter } from "expo-router";

import type { useVariableIncome } from "@/hooks/useVariableIncome";
import { IncomeSummaryCard } from "./IncomeSummaryCard";

/** The income card on Home and Budget for pay that varies. Shows nothing on fixed pay. */
export function VariableIncomeCard({ income, onAdd }: { income: ReturnType<typeof useVariableIncome>; onAdd: () => void }) {
  const router = useRouter();
  if (!income.current) return null;
  const openIncome = () => router.push("/budget/income");
  return (
    <IncomeSummaryCard
      current={income.current}
      ready={income.hasPayments}
      lastPayment={income.payments.find((payment) => payment.kind === "payment") ?? null}
      onAdd={onAdd}
      onSeeIncome={openIncome}
      onConfirmLeft={openIncome}
    />
  );
}
