import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Text } from "react-native";

import { Card } from "@/components/Card";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useAppToast } from "@/hooks/useAppToast";
import { useVaultStore } from "@/stores/vaultStore";
import type { BudgetCycle } from "@/types/budget";
import type { VariableMonth } from "@/utils/cycleIncome";
import { keptMoney } from "@/utils/keptMoney";
import { cedis } from "@/utils/moneyProjects/format";

const answeredKey = (cycleId: string) => `@cediwise_kept_money_answered:${cycleId}`;

/** Asked once after someone goes back to fixed pay: what to do with money kept for slow months. */
export function KeptMoneyCard({ cycles, activeCycle, months }: {
  cycles: BudgetCycle[];
  activeCycle: BudgetCycle | null;
  months: VariableMonth[];
}) {
  const kept = keptMoney(cycles, activeCycle, months);
  const cycleId = kept?.cycleId ?? null;
  const [openFor, setOpenFor] = useState<string | null>(null);
  const vaultLoading = useVaultStore((s) => s.isLoading);
  const { showSuccess, showError } = useAppToast();

  useEffect(() => {
    if (!cycleId) return;
    let active = true;
    void AsyncStorage.getItem(answeredKey(cycleId)).then((answered) => {
      if (active && !answered) setOpenFor(cycleId);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [cycleId]);

  if (!kept || openFor !== kept.cycleId) return null;

  const answer = async (addToSavings: boolean) => {
    setOpenFor(null);
    try {
      // Saved first, so a second tap or a restart cannot add the money twice.
      await AsyncStorage.setItem(answeredKey(kept.cycleId), "1");
      if (!addToSavings) return;
      const vault = useVaultStore.getState();
      const starting = vault.deposits.find((deposit) => deposit.source === "initial")?.amount ?? 0;
      await vault.setInitialBalance(starting + kept.amount);
      showSuccess(`${cedis(kept.amount)} added to Savings`);
    } catch {
      showError("Could not add it to Savings", "You can change your starting balance in Savings.");
    }
  };

  return (
    <Card tone="accent" className="gap-3">
      <Text className="text-white text-lg font-semibold">You have {cedis(kept.amount)} left over</Text>
      <Text className="text-slate-300 text-sm">You kept this for slow months. Your pay is now the same each month, so you can move it to Savings.</Text>
      <PrimaryButton disabled={vaultLoading} onPress={() => void answer(true)}>Add to Savings</PrimaryButton>
      <SecondaryButton onPress={() => void answer(false)}>Not now</SecondaryButton>
    </Card>
  );
}
