import * as Haptics from "expo-haptics";
import { CalendarClock } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";

import type {
  BudgetBucket,
  BudgetCategory,
  RecurringExpense,
  RecurringExpenseFrequency,
} from "@/types/budget";
import {
  parseOptionalRecurringEndDateYmd,
  recurringEndDateError,
  toMonthlyEquivalentAmount,
} from "@/utils/recurringHelpers";
import { reconcileBudgetCategorySelection } from "@/utils/budgetCategorySelection";
import { AppDialog } from "./AppDialog";
import { AppTextField } from "./AppTextField";
import { ButtonText } from "./ButtonText";
import { PrimaryButton } from "./PrimaryButton";
import { CustomBottomSheet } from "./common/CustomBottomSheet";
import { NativeDateSelection } from "./common/NativeDateSelection";

const toYmd = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Local calendar date; `new Date("YYYY-MM-DD")` would be read as UTC. */
const fromYmd = (ymd: string) => {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const FREQUENCIES: { value: RecurringExpenseFrequency; label: string }[] = [
  { value: "weekly", label: "Weekly" },
  { value: "bi_weekly", label: "Bi-weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "annually", label: "Annually" },
];

const BUCKETS: { value: BudgetBucket; label: string }[] = [
  { value: "needs", label: "Needs" },
  { value: "wants", label: "Wants" },
  { value: "savings", label: "Savings" },
];

export type RecurringExpenseModalPayload = {
  name: string;
  amount: number;
  frequency: RecurringExpenseFrequency;
  bucket: BudgetBucket;
  autoAllocate?: boolean;
  categoryId?: string | null;
  startDate: string;
  endDate?: string | null;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onSubmit: (payload: RecurringExpenseModalPayload) => void | Promise<void>;
  editing?: RecurringExpense | null;
  cycleCategories?: BudgetCategory[];
  preservedCategory?: BudgetCategory | null;
  peerRecurring?: RecurringExpense[];
  netIncomeMonthly?: number;
};

export function AddRecurringExpenseModal({
  visible,
  onClose,
  onSubmit,
  editing = null,
  cycleCategories = [],
  preservedCategory = null,
  peerRecurring = [],
  netIncomeMonthly,
}: Props) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] =
    useState<RecurringExpenseFrequency>("monthly");
  const [bucket, setBucket] = useState<BudgetBucket>("wants");
  const [autoAllocate, setAutoAllocate] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(() => toYmd(new Date()));
  const [endDate, setEndDate] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const bucketCategories = useMemo(
    () => cycleCategories.filter((c) => c.bucket === bucket && !c.isArchived),
    [cycleCategories, bucket],
  );
  const preservedUnavailableCategory = editing && preservedCategory?.id === categoryId && preservedCategory.bucket === bucket &&
    !bucketCategories.some((category) => category.id === categoryId)
    ? preservedCategory
    : undefined;

  useEffect(() => {
    if (!visible) return;
    setError(undefined);
    if (editing) {
      setName(editing.name);
      setAmount(String(editing.amount));
      setFrequency(editing.frequency);
      setBucket(editing.bucket);
      setAutoAllocate(editing.autoAllocate);
      setCategoryId(editing.categoryId ?? null);
      setStartDate(editing.startDate);
      setEndDate(editing.endDate ?? "");
    } else {
      setName("");
      setAmount("");
      setFrequency("monthly");
      setBucket("wants");
      setAutoAllocate(false);
      setCategoryId(null);
      setStartDate(toYmd(new Date()));
      setEndDate("");
    }
  }, [visible, editing]);

  useEffect(() => {
    const next = reconcileBudgetCategorySelection(categoryId, bucketCategories.map((category) => category.id), {
      editing: !!editing,
    });
    if (next !== categoryId) setCategoryId(next);
  }, [bucketCategories, categoryId, editing]);

  const startYmd = startDate;

  const incomeCapWarning = useMemo(() => {
    const parsed = parseFloat(String(amount).replace(/,/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    if (typeof netIncomeMonthly !== "number" || netIncomeMonthly <= 0)
      return null;
    const monthlyNew = toMonthlyEquivalentAmount(parsed, frequency);
    const others = peerRecurring
      .filter((e) => e.id !== editing?.id && e.isActive)
      .reduce(
        (s, e) => s + toMonthlyEquivalentAmount(e.amount, e.frequency),
        0,
      );
    if (others + monthlyNew > netIncomeMonthly * 0.95) {
      return "Tracked recurring bills are close to your net income — remember to log payments under Expenses.";
    }
    return null;
  }, [amount, editing?.id, frequency, netIncomeMonthly, peerRecurring]);

  const handleOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  const handleClose = () => {
    Haptics.selectionAsync().catch(() => {});
    onClose();
  };

  const handleSubmit = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Name must be at least 2 characters");
      return;
    }
    const parsed = parseFloat(String(amount).replace(/,/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Enter a valid amount");
      return;
    }

    const dup = peerRecurring.some(
      (e) =>
        e.id !== editing?.id &&
        e.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (dup) {
      setError("You already have a recurring expense with this name");
      return;
    }

    if (
      typeof netIncomeMonthly === "number" &&
      netIncomeMonthly > 0 &&
      parsed > netIncomeMonthly * 1.5
    ) {
      setError(
        "Amount is much larger than your monthly income — check for a typo",
      );
      return;
    }

    if (autoAllocate && categoryId) {
      const cat = cycleCategories.find((c) => c.id === categoryId) ??
        (editing?.categoryId === categoryId ? preservedCategory ?? undefined : undefined);
      if (!cat || cat.bucket !== bucket) {
        setError("Pick a category in the selected bucket, or clear category");
        return;
      }
    }

    const endParsed = parseOptionalRecurringEndDateYmd(endDate);
    if (!endParsed.ok) {
      setError(endParsed.error);
      return;
    }
    const rangeError = recurringEndDateError(endParsed.value, startYmd);
    if (rangeError) {
      setError(rangeError);
      return;
    }

    const payload: RecurringExpenseModalPayload = {
      name: trimmed,
      amount: parsed,
      frequency,
      bucket,
      autoAllocate,
      categoryId: autoAllocate ? categoryId : null,
      startDate: startYmd,
      endDate: endParsed.value,
    };

    setSubmitting(true);
    setError(undefined);
    try {
      await Promise.resolve(onSubmit(payload));
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not save. Check your connection and try again.";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const title = editing ? "Edit Recurring Expense" : "Add Recurring Expense";

  const form = (
    <View className="gap-3">
      {error ? (
        <Text
          style={styles.errorText}
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
        >
          {error}
        </Text>
      ) : null}

      <View style={styles.field}>
        <AppTextField
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Netflix, Gym"
        />
      </View>

      <View style={styles.field}>
        <AppTextField
          label="Amount (GHS)"
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="0.00"
          returnKeyType="done"
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Frequency</Text>
        <View style={styles.rowWrap}>
          {FREQUENCIES.map((f) => (
            <Pressable
              key={f.value}
              accessibilityRole="button"
              accessibilityState={{ selected: frequency === f.value }}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setFrequency(f.value);
              }}
              style={[
                styles.chip,
                frequency === f.value && styles.chipActive,
              ]}>
              <Text
                style={[
                  styles.chipText,
                  frequency === f.value && styles.chipTextActive,
                ]}>
                {f.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Bucket</Text>
        <View style={styles.row}>
          {BUCKETS.map((b) => (
            <Pressable
              key={b.value}
              accessibilityRole="button"
              accessibilityState={{ selected: bucket === b.value }}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                if (b.value !== bucket) setCategoryId(null);
                setBucket(b.value);
              }}
              style={[styles.chip, bucket === b.value && styles.chipActive]}>
              <Text
                style={[
                  styles.chipText,
                  bucket === b.value && styles.chipTextActive,
                ]}>
                {b.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Starts</Text>
        {editing ? (
          <Text style={styles.dateValue}>{startYmd}</Text>
        ) : (
          <NativeDateSelection
            value={fromYmd(startYmd)}
            onChange={(date) => setStartDate(toYmd(date))}
          />
        )}
        <Text style={styles.dateHint}>This is a budget plan. It will not create expense entries automatically.</Text>
      </View>

      {autoAllocate && (bucketCategories.length > 0 || preservedUnavailableCategory) ? (
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>
            Category (optional — reserves limit when set)
          </Text>
          <View style={styles.rowWrap}>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setCategoryId(null);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: categoryId == null }}
              style={[styles.chip, categoryId == null && styles.chipActive]}>
              <Text
                style={[
                  styles.chipText,
                  categoryId == null && styles.chipTextActive,
                ]}>
                None
              </Text>
            </Pressable>
            {preservedUnavailableCategory ? (
              <View key={preservedUnavailableCategory.id} style={[styles.chip, styles.archivedChip]}>
                <Text style={styles.archivedChipText} numberOfLines={1}>{preservedUnavailableCategory.name} ({preservedUnavailableCategory.isArchived ? "archived" : "past cycle"})</Text>
              </View>
            ) : null}
            {bucketCategories.map((c) => (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                accessibilityState={{ selected: categoryId === c.id }}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setCategoryId(c.id);
                }}
                style={[
                  styles.chip,
                  categoryId === c.id && styles.chipActive,
                ]}>
                <Text
                  style={[
                    styles.chipText,
                    categoryId === c.id && styles.chipTextActive,
                  ]}
                  numberOfLines={1}>
                  {c.name}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={styles.fieldLabel}>End date (optional)</Text>
        {endDate ? (
          <>
            <NativeDateSelection
              value={fromYmd(endDate)}
              minimumDate={fromYmd(startYmd)}
              onChange={(date) => setEndDate(toYmd(date))}
            />
            <Pressable onPress={() => setEndDate("")} accessibilityRole="button" style={styles.chip}>
              <Text style={styles.chipText}>Remove end date</Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            onPress={() => {
              const today = toYmd(new Date());
              setEndDate(today < startYmd ? startYmd : today);
            }}
            accessibilityRole="button"
            accessibilityHint="Ongoing until you add an end date"
            style={styles.chip}>
            <Text style={styles.chipText}>Ongoing · Add end date</Text>
          </Pressable>
        )}
      </View>

      <Pressable
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          if (autoAllocate) setCategoryId(null);
          setAutoAllocate(!autoAllocate);
        }}
        accessibilityRole="switch"
        accessibilityState={{ checked: autoAllocate }}
        style={styles.toggleRow}>
        <View style={styles.toggleCopy}>
          <Text style={styles.toggleLabel}>Auto-allocate to category</Text>
          <Text style={styles.toggleHint}>
            Optional — reserves category limit; log under Expenses when paid.
          </Text>
        </View>
        <View style={[styles.toggle, autoAllocate && styles.toggleOn]}>
          <View
            style={[styles.toggleThumb, autoAllocate && styles.toggleThumbOn]}
          />
        </View>
      </Pressable>

      {incomeCapWarning ? (
        <Text style={styles.warnText}>{incomeCapWarning}</Text>
      ) : null}
    </View>
  );

  if (Platform.OS === "android") {
    return (
      <CustomBottomSheet
        title={title}
        titleIcon={<CalendarClock size={22} color="#10B981" />}
        description="Subscriptions, memberships, or regular payments"
        isOpen={visible}
        onOpenChange={handleOpenChange}
        initialDetent="large"
        interactiveDismissDisabled={submitting}
      >
        {form}
        <View style={styles.sheetAction}>
          <PrimaryButton
            onPress={handleSubmit}
            loading={submitting}
            disabled={submitting}
          >
            <ButtonText>{editing ? "Save" : "Add"}</ButtonText>
          </PrimaryButton>
        </View>
      </CustomBottomSheet>
    );
  }

  return (
    <AppDialog
      visible={visible}
      onOpenChange={handleOpenChange}
      icon={<CalendarClock size={22} color="#10B981" />}
      title={title}
      description="Subscriptions, memberships, or regular payments"
      primaryLabel={editing ? "Save" : "Add"}
      onPrimary={handleSubmit}
      onClose={handleClose}
      loading={submitting}
      // Keep Save/Add fixed while the fields scroll above the keyboard on iOS.
      scrollableChildren
      revealActionsOnKeyboard
    >
      {form}
    </AppDialog>
  );
}

const styles = StyleSheet.create({
  sheetAction: { marginTop: 16, marginHorizontal: 24 },
  field: { gap: 6 },
  fieldLabel: {
    fontSize: 12,
    color: "#94A3AF",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  row: { flexDirection: "row", gap: 10 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "rgba(148, 163, 184, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.25)",
    maxWidth: "100%",
  },
  chipActive: {
    backgroundColor: "rgba(34, 197, 94, 0.18)",
    borderColor: "rgba(34, 197, 94, 0.45)",
  },
  chipText: {
    fontSize: 13,
    color: "#CBD5F5",
  },
  chipTextActive: { color: "#F8FAFC" },
  archivedChip: { backgroundColor: "rgba(245, 158, 11, 0.10)", borderColor: "rgba(245, 158, 11, 0.4)" },
  archivedChipText: { color: "#FEF3C7", fontSize: 13 },
  dateValue: { color: "#F8FAFC", fontSize: 15, paddingVertical: 8 },
  dateHint: { color: "#94A3B8", fontSize: 12, lineHeight: 17 },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 8,
  },
  toggleCopy: {
    flex: 1,
    gap: 4,
  },
  toggleLabel: {
    fontSize: 14,
    color: "#E2E8F0",
  },
  toggleHint: {
    fontSize: 11,
    color: "#94A3B8",
    lineHeight: 15,
  },
  toggle: {
    width: 48,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(148, 163, 184, 0.3)",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  toggleOn: { backgroundColor: "rgba(34, 197, 94, 0.5)" },
  toggleThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#94A3B8",
  },
  toggleThumbOn: {
    alignSelf: "flex-end",
    backgroundColor: "#FFFFFF",
  },
  warnText: {
    color: "#FBBF24",
    fontSize: 12,
    marginTop: 4,
    textAlign: "center",
  },
  errorText: {
    color: "#FCA5A5",
    fontSize: 12,
    marginTop: 4,
    textAlign: "center",
  },
});
