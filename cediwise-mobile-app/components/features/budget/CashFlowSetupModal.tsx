import { Button } from '@/components/PlatformButton';
import { AppTextField } from "@/components/AppTextField";
import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { useCashFlowStore } from "@/stores/cashFlowStore";
import { formatCurrency } from "@/utils/formatCurrency";

import { usePostHog } from "posthog-react-native";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Card } from "@/components/Card";

type Props = {
  visible: boolean;
  onClose: () => void;
  prefillBalance?: number | null;
  prefillMonthlyIncome?: number | null;
};

export function CashFlowSetupModal({
  visible,
  onClose,
  prefillBalance,
  prefillMonthlyIncome,
}: Props) {
  const posthog = usePostHog();
  const { setupCashFlow } = useCashFlowStore();

  const [balance, setBalance] = useState(prefillBalance == null ? "" : prefillBalance.toFixed(2));
  const [monthlyIncome, setMonthlyIncome] = useState(prefillMonthlyIncome == null ? "" : prefillMonthlyIncome.toFixed(2));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedBalance = parseFloat(balance.replace(/,/g, ""));
  const parsedIncome = parseFloat(monthlyIncome.replace(/,/g, ""));

  const isValid =
    !isNaN(parsedBalance) &&
    parsedBalance >= 0 &&
    !isNaN(parsedIncome) &&
    parsedIncome >= 0;

  async function handleSubmit() {
    if (!isValid || isSubmitting) return;
    setError(null);
    setIsSubmitting(true);

    try {
      await setupCashFlow({
        balance: parsedBalance,
        monthlyIncome: parsedIncome,
      });

      posthog?.capture("cash_flow_setup_completed", {
        has_income: parsedIncome > 0,
      });

      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Setup failed. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <CustomBottomSheet
      title="Set up Cash Flow"
      description="Confirm your current balance and net monthly income"
      isOpen={visible}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}>
      <View className="mb-4">
        <Text className="text-slate-500 text-xs mb-2">
          {
            "What's in your account right now? Be as accurate as possible."
          }
        </Text>
        <AppTextField
          label="Current balance (GHS)"
          value={balance}
          onChangeText={setBalance}
          keyboardType="decimal-pad"
          placeholder="e.g. 2,500"
          returnKeyType="next"
        />
      </View>

      <View className="mb-4">
        <Text className="text-slate-500 text-xs mb-2">
          Your take-home pay after PAYE and SSNIT deductions. Enter 0 to exclude scheduled income.
        </Text>
        <AppTextField
          label="Net monthly salary (GHS)"
          value={monthlyIncome}
          onChangeText={setMonthlyIncome}
          keyboardType="decimal-pad"
          placeholder="e.g. 3,800 or 0"
          returnKeyType="next"
        />
      </View>

      <Text className="text-slate-500 text-xs mb-5">Payday is read from your Budget preferences.</Text>

      {parsedBalance > 0 && parsedIncome > 0 && (
        <Card tone="accent" padding="sm" className="mb-4">
          <Text className="text-emerald-400 text-sm font-semibold mb-1">
            Starting balance
          </Text>
          <Text className="text-white text-2xl font-bold">
            GHS {formatCurrency(parsedBalance)}
          </Text>
          <Text className="text-slate-400 text-xs mt-1">
            Monthly income: GHS {formatCurrency(parsedIncome)}
          </Text>
        </Card>
      )}

      {error ? (
        <Card tone="danger" padding="sm" className="mb-4">
          <Text className="text-red-400 text-sm">{error}</Text>
        </Card>
      ) : null}

      <View className="gap-3">
        <Button
          onPress={handleSubmit}
          isDisabled={!isValid || isSubmitting}>
          {isSubmitting ? (
            <ActivityIndicator size="small" color="#020617" />
          ) : null}
          <Text
            className="text-slate-950 font-semibold">
            {isSubmitting ? "Setting up…" : "Start tracking"}
          </Text>
        </Button>

        <Button
          variant="secondary"
          onPress={onClose}
          className="py-3 items-center active:opacity-70">
          <Text className="text-white text-sm">Cancel</Text>
        </Button>
      </View>
    </CustomBottomSheet>
  );
}
