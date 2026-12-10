import * as Haptics from "expo-haptics";
import { CreditCard } from 'lucide-react-native';
import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { AppDialog } from './AppDialog';
import { AppTextField } from "./AppTextField";
import { NativeDateSelection } from "./common/NativeDateSelection";

const toYmd = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Local calendar date; `new Date("YYYY-MM-DD")` would be read as UTC. */
const fromYmd = (ymd: string) => {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(year, month - 1, day);
};
import type {
  DebtInterestRatePeriod,
  DebtLoanType,
  DebtPrepaymentTreatment,
  DebtRepaymentFrequency,
  DebtTermUnit,
} from "@/types/budget";

export type AddDebtSubmitPayload = {
  name: string;
  totalAmount: number;
  remainingAmount: number;
  monthlyPayment: number;
  interestRate?: number | null;
  loanType: DebtLoanType;
  interestRatePeriod: DebtInterestRatePeriod;
  quotedTotalRepayable: number | null;
  termCount: number | null;
  termUnit: DebtTermUnit | null;
  repaymentFrequency: DebtRepaymentFrequency;
  scheduledPaymentAmount: number | null;
  nextPaymentDate: string | null;
  prepaymentTreatment: DebtPrepaymentTreatment;
  sourceCycleId?: string | null;
};

export type AddDebtInitialValues = {
  name: string;
  totalAmount: number;
  remainingAmount: number;
  monthlyPayment: number;
  loanType?: DebtLoanType;
  interestRate?: number | null;
  interestRatePeriod?: DebtInterestRatePeriod;
  quotedTotalRepayable?: number | null;
  termCount?: number | null;
  termUnit?: DebtTermUnit | null;
  repaymentFrequency?: DebtRepaymentFrequency;
  scheduledPaymentAmount?: number | null;
  nextPaymentDate?: string | null;
  prepaymentTreatment?: DebtPrepaymentTreatment;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onSubmit: (payload: AddDebtSubmitPayload) => void | Promise<void>;
  /** Pre-fill form (e.g. from deficit "Financed" flow) */
  initialValues?: AddDebtInitialValues | null;
  editing?: boolean;
  /** Cycle where overspend occurred (deficit flow) */
  sourceCycleId?: string | null;
};

export function AddDebtModal({
  visible,
  onClose,
  onSubmit,
  initialValues,
  editing = false,
  sourceCycleId,
}: Props) {
  const [name, setName] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [remainingAmount, setRemainingAmount] = useState("");
  const [interestRate, setInterestRate] = useState("");
  const [loanType, setLoanType] = useState<DebtLoanType>("unspecified");
  const [interestRatePeriod, setInterestRatePeriod] =
    useState<DebtInterestRatePeriod>("unknown");
  const [quotedTotalRepayable, setQuotedTotalRepayable] = useState("");
  const [termCount, setTermCount] = useState("");
  const [termUnit, setTermUnit] = useState<DebtTermUnit>("months");
  const [repaymentFrequency, setRepaymentFrequency] =
    useState<DebtRepaymentFrequency>("monthly");
  const [scheduledPaymentAmount, setScheduledPaymentAmount] = useState("");
  const [nextPaymentDate, setNextPaymentDate] = useState("");
  const [prepaymentTreatment, setPrepaymentTreatment] =
    useState<DebtPrepaymentTreatment>("unknown");
  const [error, setError] = useState<string | undefined>();


  useEffect(() => {
    if (visible) {
      setError(undefined);
      if (initialValues) {
        setName(initialValues.name);
        setTotalAmount(String(initialValues.totalAmount));
        setRemainingAmount(String(initialValues.remainingAmount));
        setLoanType(initialValues.loanType ?? "unspecified");
        setInterestRate(initialValues.interestRate == null ? "" : String(initialValues.interestRate));
        setInterestRatePeriod(initialValues.interestRatePeriod ?? "unknown");
        setQuotedTotalRepayable(
          initialValues.quotedTotalRepayable == null
            ? ""
            : String(initialValues.quotedTotalRepayable),
        );
        setTermCount(initialValues.termCount == null ? "" : String(initialValues.termCount));
        setTermUnit(initialValues.termUnit ?? "months");
        setRepaymentFrequency(initialValues.repaymentFrequency ?? "monthly");
        setScheduledPaymentAmount(
          String(initialValues.scheduledPaymentAmount ?? initialValues.monthlyPayment),
        );
        setNextPaymentDate(initialValues.nextPaymentDate ?? "");
        setPrepaymentTreatment(initialValues.prepaymentTreatment ?? "unknown");
      } else {
        setName("");
        setTotalAmount("");
        setRemainingAmount("");
        setLoanType("unspecified");
        setInterestRate("");
        setInterestRatePeriod("unknown");
        setQuotedTotalRepayable("");
        setTermCount("");
        setTermUnit("months");
        setRepaymentFrequency("monthly");
        setScheduledPaymentAmount("");
        setNextPaymentDate("");
        setPrepaymentTreatment("unknown");
      }
    }
  }, [visible, initialValues]);

  const handleOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  const handleClose = () => {
    Haptics.selectionAsync().catch(() => { });
    onClose();
  };

  const parseNum = (v: string) => {
    const trimmed = v.trim();
    return trimmed ? Number(trimmed.replace(/,/g, "")) : null;
  };

  const handleSubmit = async () => {
    const trimmed = name.trim();
    const total = parseNum(totalAmount) ?? 0;
    const remaining = parseNum(remainingAmount) ?? 0;
    const payment = parseNum(scheduledPaymentAmount);
    const rate = parseNum(interestRate);
    const quotedTotal = parseNum(quotedTotalRepayable);
    const term = termCount.trim() ? Number(termCount) : null;
    const nextDate = nextPaymentDate.trim() || null;

    if (!trimmed) {
      setError("Enter a name");
      return;
    }
    if (!Number.isFinite(total) || total <= 0) {
      setError("Enter total debt amount");
      return;
    }
    if (!editing && (!Number.isFinite(remaining) || remaining <= 0 || remaining > total)) {
      setError("Remaining amount must be between 0 and total");
      return;
    }
    if (payment !== null && (!Number.isFinite(payment) || payment <= 0)) {
      setError("Installment amount must be greater than 0");
      return;
    }
    if ((repaymentFrequency === "monthly" || repaymentFrequency !== "unknown") && payment === null) {
      setError("Enter the amount due for each scheduled payment");
      return;
    }
    if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 100)) {
      setError("Interest rate must be 0–100");
      return;
    }
    if (quotedTotal !== null && (!Number.isFinite(quotedTotal) || quotedTotal <= 0)) {
      setError("Quoted total repayable must be greater than 0");
      return;
    }
    if (term !== null && (!Number.isInteger(term) || term <= 0)) {
      setError("Term must be a positive whole number");
      return;
    }
    if (nextDate && !/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      setError("Use YYYY-MM-DD for the next payment date");
      return;
    }
    if (nextDate) {
      const parsedDate = new Date(`${nextDate}T00:00:00Z`);
      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== nextDate
      ) {
        setError("Enter a real calendar date");
        return;
      }
    }
    if (term !== null && termUnit === "unknown") {
      setError("Choose the term unit");
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
    const installment = payment ?? 0;
    try {
      await onSubmit({
        name: trimmed,
        totalAmount: total,
        remainingAmount: remaining,
        monthlyPayment: repaymentFrequency === "monthly" ? installment : 0,
        interestRate: rate,
        loanType,
        interestRatePeriod: rate === null ? "unknown" : interestRatePeriod,
        quotedTotalRepayable: quotedTotal,
        termCount: term,
        termUnit: term === null ? null : termUnit,
        repaymentFrequency,
        scheduledPaymentAmount: payment,
        nextPaymentDate: nextDate,
        prepaymentTreatment,
        sourceCycleId: sourceCycleId ?? undefined,
      });
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Could not save debt. Try again.",
      );
    }
  };


  return (
    <AppDialog
      visible={visible}
      onOpenChange={handleOpenChange}
      icon={<CreditCard size={22} color="#10B981" />}
      title={editing ? "Edit Debt" : "Add Debt"}
      description="Record loan terms. Payoff estimates remain principal-only."
      primaryLabel={editing ? "Save" : "Add"}
      onPrimary={handleSubmit}
      onClose={handleClose}
    >
      <View className="gap-3">
        <View style={styles.field}>
          <AppTextField
            label="Name"
            value={name}
            onChangeText={setName}
            placeholder="e.g. Student Loan, Credit Card"
          />
        </View>

        <View style={styles.field}>
          <AppTextField
            label="Total Amount (GHS)"
            value={totalAmount}
            onChangeText={setTotalAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
          />
        </View>

        {editing ? (
          <Text style={styles.balanceNote}>
            Current balance changes only when you record or void a payment.
          </Text>
        ) : (
          <View style={styles.field}>
            <AppTextField
              label="Remaining Balance (GHS)"
              value={remainingAmount}
              onChangeText={setRemainingAmount}
              keyboardType="decimal-pad"
              placeholder="0.00"
            />
          </View>
        )}

        <View style={styles.field}>
          <AppTextField
            label="Scheduled installment (GHS)"
            value={scheduledPaymentAmount}
            onChangeText={setScheduledPaymentAmount}
            keyboardType="decimal-pad"
            placeholder="Amount due each payment"
          />
        </View>

        <OptionField
          label="Repayment frequency"
          values={["monthly", "weekly", "biweekly", "twice_monthly", "daily", "quarterly", "other", "unknown"]}
          selected={repaymentFrequency}
          hints={REPAYMENT_FREQUENCY_HINTS}
          onSelect={(value) => {
            const nextFrequency = value as DebtRepaymentFrequency;
            if (nextFrequency !== repaymentFrequency) {
              setScheduledPaymentAmount("");
              setRepaymentFrequency(nextFrequency);
            }
          }}
        />

        <OptionField
          label="Loan type"
          values={["unspecified", "reducing_balance", "flat_rate", "fixed_total"]}
          selected={loanType}
          hints={LOAN_TYPE_HINTS}
          onSelect={(value) => {
            const nextType = value as DebtLoanType;
            setLoanType(nextType);
            if (nextType !== "flat_rate" && nextType !== "fixed_total") {
              setQuotedTotalRepayable("");
              setTermCount("");
            }
          }}
        />

        <View style={styles.field}>
          <AppTextField
            label="Interest rate % as quoted (optional)"
            value={interestRate}
            onChangeText={setInterestRate}
            keyboardType="decimal-pad"
            placeholder="e.g. 12"
          />
        </View>

        {interestRate.trim() ? (
          <OptionField
            label="Rate period"
            values={["unknown", "monthly", "annual"]}
            selected={interestRatePeriod}
            onSelect={(value) => setInterestRatePeriod(value as DebtInterestRatePeriod)}
          />
        ) : null}

        {loanType === "flat_rate" || loanType === "fixed_total" ? (
          <>
            <View style={styles.field}>
              <AppTextField
                label="Quoted total repayable over full term (optional)"
                value={quotedTotalRepayable}
                onChangeText={setQuotedTotalRepayable}
                keyboardType="decimal-pad"
                placeholder="Include required interest and charges"
              />
            </View>
            <View style={styles.field}>
              <AppTextField
                label="Original term count (optional)"
                value={termCount}
                onChangeText={setTermCount}
                keyboardType="number-pad"
                placeholder="e.g. 12"
              />
            </View>
            {termCount.trim() ? (
              <OptionField
                label="Term unit"
                values={["days", "weeks", "months", "years"]}
                selected={termUnit}
                onSelect={(value) => setTermUnit(value as DebtTermUnit)}
              />
            ) : null}
          </>
        ) : null}

        <View style={styles.field}>
          <Text style={styles.optionLabel}>Next payment date (optional)</Text>
          <View style={styles.dateSlot}>
            <NativeDateSelection
              value={nextPaymentDate ? fromYmd(nextPaymentDate) : new Date()}
              onChange={(date) => setNextPaymentDate(toYmd(date))}
            />
          </View>
          {nextPaymentDate ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear next payment date"
              onPress={() => setNextPaymentDate("")}
              style={styles.clearDate}>
              <Text style={styles.clearDateText}>Clear date</Text>
            </Pressable>
          ) : null}
        </View>

        <OptionField
          label="Early payment treatment"
          values={["unknown", "reduces_cost", "does_not_reduce_total", "not_allowed"]}
          selected={prepaymentTreatment}
          hints={EARLY_PAYMENT_HINTS}
          onSelect={(value) => setPrepaymentTreatment(value as DebtPrepaymentTreatment)}
        />

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    </AppDialog>
  );
}

const REPAYMENT_FREQUENCY_HINTS: Record<string, string> = {
  monthly: "Paid once a month.",
  weekly: "Paid once a week.",
  biweekly: "Paid every two weeks.",
  twice_monthly: "Paid twice a month.",
  daily: "Paid every day.",
  quarterly: "Paid every three months.",
  other: "A schedule not listed here.",
  unknown: "Not sure yet. You can change this later.",
};

const LOAN_TYPE_HINTS: Record<string, string> = {
  unspecified: "Not sure yet, or the loan doesn't fit the other types.",
  reducing_balance: "Interest is charged on the amount still owed.",
  flat_rate: "Interest is calculated on the original amount borrowed.",
  fixed_total: "A fixed total is repaid over the term.",
};

const EARLY_PAYMENT_HINTS: Record<string, string> = {
  unknown: "Not sure how early payments are handled.",
  reduces_cost: "Paying early lowers the total interest.",
  does_not_reduce_total: "Paying early doesn't lower the total you owe.",
  not_allowed: "Early payments aren't permitted.",
};

function OptionField({
  label,
  values,
  selected,
  onSelect,
  hints,
}: {
  label: string;
  values: string[];
  selected: string;
  onSelect: (value: string) => void;
  hints?: Record<string, string>;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.optionLabel}>{label}</Text>
      <View style={styles.optionWrap}>
        {values.map((value) => {
          const active = value === selected;
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${label}: ${value.replaceAll("_", " ")}`}
              onPress={() => onSelect(value)}
              style={[styles.option, active && styles.optionSelected]}>
              <Text style={[styles.optionText, active && styles.optionTextSelected]}>
                {value.replaceAll("_", " ")}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {hints?.[selected] ? <Text style={styles.optionHint}>{hints[selected]}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  contentShadow: {
    ...Platform.select({
      ios: {
        shadowColor: "#020617",
        shadowOpacity: 0.35,
        shadowRadius: 28,
        shadowOffset: { width: 0, height: 12 },
      },
      android: { elevation: 18 },
    }),
  },
  content: {
    padding: 24,
    paddingTop: 50,
    gap: 12,
  },
  field: { gap: 6 },
  balanceNote: { color: "#94a3b8", fontSize: 12, lineHeight: 18 },
  dateSlot: { width: "100%", alignSelf: "stretch", marginTop: 14 },
  optionHint: { color: "#94a3b8", fontSize: 12, lineHeight: 17, marginTop: 4 },
  clearDate: { alignSelf: "flex-start", paddingVertical: 4 },
  clearDateText: { color: "#6ee7b7", fontSize: 13, fontWeight: "600" },
  optionLabel: { color: "#cbd5e1", fontSize: 13, fontWeight: "600" },
  optionWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  optionSelected: { borderColor: "#10b981", backgroundColor: "rgba(16,185,129,0.12)" },
  optionText: { color: "#94a3b8", fontSize: 12, textTransform: "capitalize" },
  optionTextSelected: { color: "#6ee7b7" },
  errorText: {
    color: "#FCA5A5",
    fontSize: 12,
    marginTop: 4,
    textAlign: "center",
  },
});
