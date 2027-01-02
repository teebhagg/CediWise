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
  const [saving, setSaving] = useState(false);
  const vaultLoading = useVaultStore((s) => s.isLoading);
  // Savings has one entry for each month, so this also knows about a move made on another phone.
  const moved = useVaultStore((s) => s.deposits.some((d) => d.source === "cycle_rollover" && d.sourceCycleId === cycleId));
  const { showSuccess, showError } = useAppToast();

  useEffect(() => {
    if (!cycleId) return;
    let active = true;
    void AsyncStorage.getItem(answeredKey(cycleId)).then((answered) => {
      if (active && !answered) setOpenFor(cycleId);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [cycleId]);

  if (!kept || moved || openFor !== kept.cycleId) return null;

  const notNow = () => {
    setOpenFor(null);
    void AsyncStorage.setItem(answeredKey(kept.cycleId), "1").catch(() => undefined);
  };
  const addToSavings = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const deposit = await useVaultStore.getState().moveKeptMoney(kept.cycleId, kept.amount);
      showSuccess(`${cedis(deposit.amount)} is now in Savings`);
    } catch {
      showError("Not added to Savings", "Check your connection, refresh your budget and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card tone="accent" className="gap-3">
      <Text className="text-white text-lg font-semibold">You have {cedis(kept.amount)} left over</Text>
      <Text className="text-slate-300 text-sm">You kept this for slow months. Your pay is now the same each month, so you can move it to Savings.</Text>
      <PrimaryButton disabled={vaultLoading || saving} onPress={() => void addToSavings()}>Add to Savings</PrimaryButton>
      <SecondaryButton disabled={saving} onPress={notNow}>Not now</SecondaryButton>
    </Card>
  );
}
