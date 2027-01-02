import { useState } from "react";
import { Text, View } from "react-native";

import { AppTextField } from "@/components/AppTextField";
import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useAppToast } from "@/hooks/useAppToast";
import { useIncomePaymentsStore } from "@/stores/incomePaymentsStore";
import type { VariableMonth } from "@/utils/cycleIncome";
import { carriedInForLeftNow } from "@/utils/incomePayments";
import { parseAmount } from "@/utils/moneyProjects/rentAdvance";

type Change = { incomeTarget?: number; carriedInConfirmed?: number };
type Question = "left" | "budget";

const COPY: Record<Question, { title: string; label: string; help: string }> = {
  left: {
    title: "How much do you have left?",
    label: "Money you have left now (₵)",
    help: "Count only money for living costs. We’ll update your budget to match.",
  },
  budget: {
    title: "This month’s budget",
    label: "Budget for this month (₵)",
    help: "This changes this month only. Your usual monthly budget stays the same.",
  },
};

const NOT_LOADED = "We haven’t loaded all your payments and expenses yet. Check your connection and try again.";

/**
 * Two corrections to a varying-pay month: what is left, and this month's budget. Render `sheets` outside the scroll view.
 * What is left can only be corrected once `balanceKnown`: anything still missing would be added again when it loads.
 */
export function useMonthMoneyEditor(
  current: VariableMonth | null, balanceKnown: boolean, save: (cycleId: string, change: Change) => Promise<void>,
) {
  const [question, setQuestion] = useState<Question | null>(null);
  const { showSuccess, showError } = useAppToast();
  const copy = question ? COPY[question] : null;

  const submit = async (amount: number): Promise<string | null> => {
    if (!current || !question) return null;
    let change: Change = { incomeTarget: amount };
    if (question === "left") {
      if (!balanceKnown) return NOT_LOADED;
      const carriedInConfirmed = carriedInForLeftNow(amount, current);
      if (carriedInConfirmed === null) return "Your records show more than this. Add the expenses you haven’t logged yet.";
      change = { carriedInConfirmed };
    } else if (amount === 0) {
      return "Enter an amount above zero, like 1500.";
    }
    try {
      await save(current.cycleId, change);
      setQuestion(null);
      showSuccess("Budget updated");
    } catch {
      showError("Could not save", "Try again.");
    }
    return null;
  };

  return {
    askLeft: () => {
      if (balanceKnown) return setQuestion("left");
      void useIncomePaymentsStore.getState().refresh();
      showError("Can’t correct this yet", NOT_LOADED);
    },
    askBudget: () => setQuestion("budget"),
    sheets: (
      <CustomBottomSheet title={copy?.title ?? ""} isOpen={question !== null} onOpenChange={(open) => { if (!open) setQuestion(null); }}>
        {question && copy ? (
          <AmountForm key={question} label={copy.label} help={copy.help} onSave={submit}
            initial={question === "budget" && current ? String(current.planIncome) : ""} />
        ) : null}
      </CustomBottomSheet>
    ),
  };
}

function AmountForm({ label, help, initial, onSave }: {
  label: string; help: string; initial: string; onSave: (amount: number) => Promise<string | null>;
}) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (saving) return;
    const amount = parseAmount(text);
    if (amount === null) return setError("Enter an amount, like 400.");
    setSaving(true);
    try {
      setError((await onSave(amount)) ?? undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 20 }}>
      <Text className="text-slate-300 text-sm">{help}</Text>
      <AppTextField label={label} value={text} error={error} keyboardType="decimal-pad" placeholder="400"
        onChangeText={(value) => { setText(value); setError(undefined); }} />
      <PrimaryButton loading={saving} onPress={() => void submit()}>Save</PrimaryButton>
    </View>
  );
}
