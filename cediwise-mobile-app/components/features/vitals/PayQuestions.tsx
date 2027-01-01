import { Text, View } from "react-native";

import { LabeledTextInput } from "@/components/LabeledTextInput";
import { Pressable } from "@/components/PlatformPressable";
import type { TaxTreatment } from "@/utils/profilePay";
import { uuidv4 } from "@/utils/uuid";
import { budgetAboveLowMonth, isContract, isVariablePay } from "./pay";
import type { Draft, StepErrors, UpdateDraft } from "./types";

// The rest of setup uses Figtree, which has one font file per weight.
const REGULAR = { fontFamily: "Figtree-Regular" };
const MEDIUM = { fontFamily: "Figtree-Medium" };
const SEMIBOLD = { fontFamily: "Figtree-SemiBold" };

type Choice<T extends string> = { value: T; label: string; description?: string };

function ErrorText({ text }: { text?: string }) {
  return text ? <Text style={REGULAR} accessibilityLiveRegion="polite" className="text-red-300 text-sm mt-2">{text}</Text> : null;
}

function Question<T extends string>({ title, choices, value, onChange, error }: {
  title: string;
  choices: Choice<T>[];
  value: T | null | undefined;
  onChange: (value: T) => void;
  error?: string;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={title}>
      <Text style={SEMIBOLD} accessibilityRole="header" className="text-slate-200 text-base mb-3">{title}</Text>
      <View className="gap-2">
        {choices.map((choice) => {
          const selected = choice.value === value;
          return (
            <Pressable
              key={choice.value}
              onPress={() => onChange(choice.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={choice.description ? `${choice.label}. ${choice.description}` : choice.label}
              className={`min-h-[52px] flex-row items-center gap-3 px-4 py-3 rounded-2xl border ${
                selected ? "border-emerald-500/60 bg-emerald-500/15" : "border-slate-400/25 bg-slate-900/40"}`}
            >
              <View className={`w-5 h-5 rounded-full border-2 items-center justify-center ${selected ? "border-emerald-500" : "border-slate-500"}`}>
                {selected ? <View className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> : null}
              </View>
              <View className="flex-1">
                <Text style={MEDIUM} className="text-slate-100 text-base">{choice.label}</Text>
                {choice.description ? <Text style={REGULAR} className="text-slate-400 text-sm mt-0.5">{choice.description}</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <ErrorText text={error} />
    </View>
  );
}

type Props = { draft: Draft; errors: StepErrors; showErrors: boolean; updateDraft: UpdateDraft };

/** "How do you earn?" and, for contract work, whether the pay changes. */
export function PayQuestions({ draft, errors, showErrors, updateDraft }: Props) {
  return (
    <>
      <Question
        title="How do you earn?"
        choices={[{ value: "salaried", label: "Salary" }, { value: "contract", label: "Contract or freelance" }]}
        value={draft.workType ?? "salaried"}
        onChange={(workType) => updateDraft({ workType })}
      />
      {isContract(draft) ? (
        <Question
          title="Is your pay the same every month?"
          choices={[{ value: "fixed", label: "Yes, it’s the same" }, { value: "variable", label: "No, it changes" }]}
          value={draft.incomePattern}
          // The ID is kept with the answers, so finishing setup twice cannot add the starting money twice.
          onChange={(incomePattern) => updateDraft({ incomePattern, openingPaymentId: draft.openingPaymentId ?? uuidv4() })}
          error={showErrors ? errors.incomePattern : undefined}
        />
      ) : null}
    </>
  );
}

const TAX_CHOICES: Choice<TaxTreatment>[] = [
  { value: "payroll", label: "Through payroll", description: "PAYE and SSNIT are taken before you’re paid." },
  { value: "client_withholds", label: "The client holds some back" },
  { value: "none", label: "Nothing is taken" },
  { value: "not_sure", label: "Not sure" },
];

export function TaxQuestion({ draft, errors, showErrors, updateDraft }: Props) {
  const variable = isVariablePay(draft);
  const help = draft.taxTreatment === "client_withholds"
    ? `${variable ? "You can record what was held back with each payment. " : ""}It may not be all the tax you owe. Check with GRA or a tax adviser.`
    : draft.taxTreatment === "not_sure"
      ? "That’s fine. Your budget will use the amount you receive, with no tax estimate."
      : null;
  return (
    <View>
      <Question
        title="How is tax taken from your pay?"
        choices={TAX_CHOICES}
        value={draft.taxTreatment}
        onChange={(taxTreatment) => updateDraft({ taxTreatment })}
        error={showErrors ? errors.taxTreatment : undefined}
      />
      {help ? <Text style={REGULAR} className="text-slate-400 text-sm mt-3">{help}</Text> : null}
    </View>
  );
}

/** The short form for pay that changes. It asks for no salary and no payday. */
export function VariablePayFields({ draft, errors, showErrors, updateDraft, askMoneyNow, keyboardAccessoryId }: Props & {
  askMoneyNow: boolean;
  keyboardAccessoryId: string;
}) {
  const input = { keyboardType: "decimal-pad", returnKeyType: "done", inputAccessoryViewID: keyboardAccessoryId } as const;
  return (
    <>
      {askMoneyNow ? (
        <LabeledTextInput
          {...input}
          label="Money you have now for living costs (GHS)"
          value={draft.moneyNow ?? ""}
          onChangeText={(moneyNow) => updateDraft({ moneyNow })}
          error={showErrors ? errors.moneyNow : undefined}
        />
      ) : null}
      <View>
        <LabeledTextInput
          {...input}
          label="Amount to live on each month (GHS)"
          value={draft.monthlyBudget ?? ""}
          onChangeText={(monthlyBudget) => updateDraft({ monthlyBudget })}
          error={showErrors ? errors.monthlyBudget : undefined}
        />
        <Text style={REGULAR} className="text-slate-400 text-sm mt-2">Include everything: needs, wants and savings.</Text>
      </View>
      <View>
        <LabeledTextInput
          {...input}
          label="Pay in a low month (GHS, optional)"
          value={draft.lowMonthIncome ?? ""}
          onChangeText={(lowMonthIncome) => updateDraft({ lowMonthIncome })}
          error={showErrors ? errors.lowMonthIncome : undefined}
        />
        {budgetAboveLowMonth(draft) ? (
          <Text style={REGULAR} accessibilityLiveRegion="polite" className="text-amber-300 text-sm mt-2">
            This is less than your monthly amount. In low months, you’ll need money left over from better ones.
          </Text>
        ) : null}
      </View>
    </>
  );
}
