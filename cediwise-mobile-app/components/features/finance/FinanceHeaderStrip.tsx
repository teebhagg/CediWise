import { AppDialog } from "@/components/AppDialog";
import { SuggestionStrip } from "@/components/common/SuggestionStrip";
import type { useFinanceSuggestion } from "@/hooks/useFinanceSuggestion";
import type { FinanceSuggestion } from "@/utils/financeSuggestions";
import { cedis, financeStripCopy } from "@/utils/financeSuggestionCopy";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { Alert, View } from "react-native";

/** Height reserved in a screen header for the strip. */
export const FINANCE_STRIP_HEIGHT = 64;

export type FinanceState = ReturnType<typeof useFinanceSuggestion>;

/**
 * The screen's one budget or debt suggestion, shown in the header. Limit changes apply on
 * tap. Debt payments ask for confirmation first, because they write a payment.
 */
export function FinanceHeaderStrip({ finance, inset = true }: { finance: FinanceState; inset?: boolean }) {
  const { suggestion, interestRateFor, dismiss, applyLimit, recordPayment, settle } = finance;
  const [pendingPayment, setPendingPayment] = useState<Extract<FinanceSuggestion, { kind: "record_payment" }> | null>(null);
  const [busy, setBusy] = useState(false);
  if (!suggestion) return null;

  const copy = financeStripCopy(suggestion, {
    interestRate: suggestion.kind === "record_payment" ? interestRateFor(suggestion.debtId) : null,
  });

  const act = async () => {
    if (busy) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (suggestion.kind === "raise_limit") {
      setBusy(true);
      try {
        await applyLimit(suggestion.categoryId, suggestion.newLimit);
        await settle(suggestion);
      } catch {
        Alert.alert("Limit not changed", "Something went wrong. Your budget is unchanged. Please try again.");
      } finally {
        setBusy(false);
      }
      return;
    }
    setPendingPayment(suggestion);
  };

  const confirmPayment = async () => {
    if (!pendingPayment) return;
    const { debtId, amount } = pendingPayment;
    setPendingPayment(null);
    setBusy(true);
    try {
      await recordPayment(debtId, amount);
      await settle(pendingPayment);
    } catch {
      Alert.alert("Payment not recorded", "Nothing was saved. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={inset ? { paddingHorizontal: 20 } : undefined}>
      <SuggestionStrip
        title={copy.title}
        subtitle={copy.subtitle}
        actionLabel={busy ? "Working…" : copy.action}
        onAct={() => void act()}
        onDismiss={dismiss}
      />
      <AppDialog
        visible={pendingPayment !== null}
        onOpenChange={(open) => {
          if (!open) setPendingPayment(null);
        }}
        title="Record this payment?"
        description={pendingPayment ? `${cedis(pendingPayment.amount)} will be recorded against ${pendingPayment.debtName} in this budget cycle.` : undefined}
        primaryLabel={pendingPayment ? `Record ${cedis(pendingPayment.amount)}` : "Record"}
        onPrimary={confirmPayment}
        secondaryLabel="Cancel"
        onSecondary={() => setPendingPayment(null)}
      />
    </View>
  );
}
