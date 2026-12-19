import { AppDialog } from "@/components/AppDialog";
import { AppTextField } from "@/components/AppTextField";
import { DEFAULT_STANDARD_HEIGHT } from "@/components/CediWiseHeader";
import { KeyboardCenteringScrollView } from "@/components/common/KeyboardCenteringScrollView";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useAppToast } from "@/hooks/useAppToast";
import { useSmeLedger } from "@/hooks/useSmeLedger";
import { useSMELedgerStore } from "@/stores/smeLedgerStore";
import { resolveSMETransactionDefaults, resolveSMETransactionEditState } from "@/utils/smeTransactionDefaults";
import type { DraftSMETransaction, PaymentMethod, TransactionType } from "@/types/sme";
import { PAYMENT_METHOD_LABELS } from "@/types/sme";
import { parseSMEAmountText } from "@/utils/smeMoMoTextImport";
import { parseSmePrefill } from "@/utils/smeSuggestionPrefill";
import { isUnchangedSMELegacyAmount } from "@/utils/smeLegacyEdit";
import { formatCurrency } from "@/utils/formatCurrency";
import { calculateVAT, extractVAT } from "@/utils/vatEngine";
import * as Haptics from "expo-haptics";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Plus,
  Pencil,
  X,
} from "lucide-react-native";
import moment, { type Moment } from "moment";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { NativeDateSelection } from "@/components/common/NativeDateSelection";
import { PaymentMethodSelect } from "@/components/features/sme/PaymentMethodSelect";
import { SmeTaskSuggestion } from "@/components/features/sme/SmeTaskSuggestion";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";

const PAYMENT_METHODS: PaymentMethod[] = ["cash", "momo", "bank", "card", "cheque", "other"];

export default function SMEBatchTransactionScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const sme = useSmeLedger();
  const { showError, showInfo } = useAppToast();
  const draftItems = useSMELedgerStore((s) => s.draftBatchTransactions);

  const params = useLocalSearchParams<{
    type?: string;
    editId?: string;
    draftId?: string;
    prefillType?: string;
    prefillDescription?: string;
    prefillCategory?: string;
    prefillAmount?: string;
    prefillPaymentMethod?: string;
  }>();
  // Pre-fill from a task suggestion. Only applies to a new entry.
  const prefill = params.editId || params.draftId ? {} : parseSmePrefill(params);
  const editingDraft = params.draftId
    ? draftItems.find((draft) => draft.tempId === params.draftId) ?? null
    : null;
  const editTransaction = params.editId
    ? sme.transactions.find((t) => t.id === params.editId)
    : null;
  const editState = resolveSMETransactionEditState(params.editId, Boolean(editTransaction), sme.isLoading);
  const isEditing = editState !== "create" || Boolean(params.draftId);
  const lastUsedDefaults = useSMELedgerStore.getState();
  const {
    transactionType: initialTxType,
    useLastUsedDefaults: shouldUseLastUsedDefaults,
  } = resolveSMETransactionDefaults({
    isEditing: Boolean(params.editId),
    editingType: editTransaction?.type,
    routeType: params.type ?? prefill.type,
    lastUsedType: lastUsedDefaults.lastUsedType,
  });

  const [txType, setTxType] = useState<TransactionType>(editingDraft?.type ?? initialTxType);
  const [amount, setAmount] = useState(editTransaction ? String(editTransaction.amount) : editingDraft ? String(editingDraft.amount) : prefill.amount ?? "");
  const [description, setDescription] = useState(editTransaction?.description ?? editingDraft?.description ?? prefill.description ?? "");
  const [category, setCategory] = useState(
    editTransaction?.category ??
      editingDraft?.category ??
      prefill.category ??
      (shouldUseLastUsedDefaults ? lastUsedDefaults.lastUsedCategory : null) ??
      "",
  );
  const [transactionDate, setTransactionDate] = useState(
    editTransaction?.transactionDate ?? editingDraft?.transactionDate ?? new Date().toISOString().split("T")[0]
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(
    editTransaction?.paymentMethod ??
      editingDraft?.paymentMethod ??
      prefill.paymentMethod ??
      (shouldUseLastUsedDefaults ? lastUsedDefaults.lastUsedPaymentMethod : null) ??
      null,
  );
  const [vatApplicable, setVatApplicable] = useState(editTransaction?.vatApplicable ?? editingDraft?.vatApplicable ?? false);
  const [notes, setNotes] = useState(editTransaction?.notes ?? editingDraft?.notes ?? "");
  const [auditReason, setAuditReason] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);

  const amountInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const availableCategories = useMemo(() => {
    return sme.categories
      .filter((c) => c.type === txType)
      .map((c) => c.name);
  }, [sme.categories, txType]);
  const selectedCategory = availableCategories.includes(category)
    ? category
    : availableCategories[0] ?? "";

  const lastEditHydrateKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (params.draftId) {
      if (!editingDraft) return;
      const key = `draft:${editingDraft.tempId}`;
      if (lastEditHydrateKeyRef.current === key) return;
      lastEditHydrateKeyRef.current = key;
      setTxType(editingDraft.type);
      setAmount(String(editingDraft.amount));
      setDescription(editingDraft.description);
      setCategory(editingDraft.category);
      setTransactionDate(editingDraft.transactionDate);
      setPaymentMethod(editingDraft.paymentMethod ?? null);
      setVatApplicable(editingDraft.vatApplicable);
      setNotes(editingDraft.notes ?? "");
      return;
    }
    if (!params.editId) {
      lastEditHydrateKeyRef.current = null;
      return;
    }
    if (!editTransaction) return;
    const key = `${editTransaction.id}:${editTransaction.updatedAt}`;
    if (lastEditHydrateKeyRef.current === key) return;
    lastEditHydrateKeyRef.current = key;
    setTxType(editTransaction.type);
    setAmount(String(editTransaction.amount));
    setDescription(editTransaction.description);
    setCategory(editTransaction.category);
    setTransactionDate(editTransaction.transactionDate);
    setPaymentMethod(editTransaction.paymentMethod ?? null);
    setVatApplicable(editTransaction.vatApplicable);
    setNotes(editTransaction.notes ?? "");
    setAuditReason("");
  }, [params.draftId, editingDraft, params.editId, editTransaction]);

  const vatPreview = useMemo(() => {
    if (
      editTransaction && isUnchangedSMELegacyAmount(amount, editTransaction, vatApplicable)
    ) {
      const vat = editTransaction.vatAmount ?? 0;
      return { vat, net: editTransaction.amount - vat };
    }
    const num = parseSMEAmountText(amount);
    if (num === null || num <= 0) return null;
    return extractVAT(num);
  }, [amount, editTransaction, vatApplicable]);

  /** Calendar bounds */
  const calendarBounds = useMemo(() => {
    const minDate = moment("1990-01-01", "YYYY-MM-DD").startOf("day");
    const maxDate =
      txType === "expense"
        ? moment().endOf("day")
        : moment().add(10, "years").endOf("day");
    return { minDate, maxDate };
  }, [txType]);

  const selectedMoment = useMemo((): Moment => {
    const m = moment(transactionDate, "YYYY-MM-DD", true);
    return m.isValid() ? m : moment().startOf("day");
  }, [transactionDate]);

  const handleCalendarChange = useCallback((date: Moment) => {
    setTransactionDate(date.format("YYYY-MM-DD"));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  const validateForm = (allowUnchangedLegacyAmount = false) => {
    const keepsLegacyAmount = Boolean(
      allowUnchangedLegacyAmount &&
      editTransaction && isUnchangedSMELegacyAmount(amount, editTransaction, vatApplicable)
    );
    const numAmount = keepsLegacyAmount
      ? editTransaction?.amount ?? null
      : parseSMEAmountText(amount);
    if (numAmount === null || numAmount <= 0) {
      setFormError("Enter a positive amount with up to two decimal places");
      return null;
    }
    if (!description.trim()) {
      setFormError("Enter a description");
      return null;
    }
    if (!selectedCategory) {
      setFormError("Select a category");
      return null;
    }
    setFormError(null);
    return numAmount;
  };

  const handleAddToList = () => {
    if (isEditing) return;
    const numAmount = validateForm();
    if (numAmount === null) return;

    try {
      Haptics.selectionAsync();
    } catch { }

    const vatAmount = calculateVAT(numAmount, vatApplicable);

    const item: Omit<DraftSMETransaction, "tempId"> = {
      type: txType,
      amount: numAmount,
      description: description.trim(),
      category: selectedCategory,
      transactionDate,
      paymentMethod,
      vatApplicable,
      vatAmount,
      notes: notes.trim() || null,
    };
    useSMELedgerStore.getState().addToDraftBatch(item);
    useSMELedgerStore.getState().setLastUsedType(txType);
    if (selectedCategory) useSMELedgerStore.getState().setLastUsedCategory(selectedCategory);
    if (paymentMethod) useSMELedgerStore.getState().setLastUsedPaymentMethod(paymentMethod);

    setAmount("");
    setDescription("");
    setNotes("");
    // Keep date and VAT preference
    setTimeout(() => amountInputRef.current?.focus(), 100);
  };

  const handleRemoveItem = useCallback((tempId: string) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch { }
    useSMELedgerStore.getState().removeFromDraftBatch(tempId);
  }, []);

  const handleEditDraft = useCallback((tempId: string) => {
    router.push({ pathname: "/sme/batch-transaction", params: { draftId: tempId } });
  }, [router]);

  const handleSaveAll = async () => {
    if (params.draftId && !editingDraft) {
      setFormError("This draft is unavailable. Return to batch review and refresh the list.");
      return;
    }
    if (isEditing && !editTransaction && !editingDraft) {
      setFormError("This transaction is unavailable. Return to the ledger and refresh before editing.");
      return;
    }
    if (editingDraft) {
      const numAmount = validateForm();
      if (numAmount === null) return;
      setIsSaving(true);
      useSMELedgerStore.getState().updateDraftBatch(editingDraft.tempId, {
        type: txType,
        amount: numAmount,
        description: description.trim(),
        category: selectedCategory,
        transactionDate,
        paymentMethod,
        vatApplicable,
        vatAmount: calculateVAT(numAmount, vatApplicable),
        notes: notes.trim() || null,
      });
      showInfo("Draft updated", "Review it again before confirming the batch.");
      setIsSaving(false);
      router.back();
      return;
    }
    // If editing a single existing transaction
    if (editTransaction) {
      const numAmount = validateForm(true);
      if (numAmount === null) return;
      if (auditReason.trim().length < 3) {
        setFormError("Enter why this transaction is being corrected (at least 3 characters).");
        return;
      }
      setIsSaving(true);
      try {
        const updateResult = await sme.updateTransaction(editTransaction.id, {
          type: txType,
          amount: numAmount,
          description: description.trim(),
          category: selectedCategory,
          transactionDate,
          paymentMethod,
          vatApplicable,
          auditReason: auditReason.trim(),
          notes: notes.trim() || null,
        });
        const needsConflictReview = !updateResult.synced && Boolean(updateResult.error) &&
          /changed on another device|no longer available/i.test(updateResult.error ?? "");
        showInfo(
          updateResult.noOp ? "No changes made" : updateResult.synced ? "Updated" : needsConflictReview ? "Correction needs review" : "Saved on this device",
          updateResult.noOp
            ? "The transaction is unchanged, so no correction was recorded."
            : updateResult.synced
              ? "Transaction updated and correction history saved."
              : needsConflictReview
                ? "Open transaction details to keep your change or use the saved version."
                : "Your correction is queued and will sync when you reconnect.",
        );
        setIsSaving(false);
        router.back();
      } catch {
        showError("Error", "Failed to update transaction");
        setIsSaving(false);
      }
      return;
    }

    // If batch list is empty, treat as single save
    if (draftItems.length === 0) {
      const numAmount = validateForm();
      if (numAmount === null) return;
      setIsSaving(true);
      try {
        const { mutationId } = await sme.addTransaction({
          type: txType,
          amount: numAmount,
          description: description.trim(),
          category: selectedCategory,
          transactionDate,
          paymentMethod,
          vatApplicable,
          notes: notes.trim() || null,
        });
        showInfo("Saved Locally", "Transaction added to sync queue");
        setIsSaving(false);
        if (mutationId) {
          const synced = await sme.syncBatch([mutationId]);
          if (synced) showInfo("Sync Complete", "Transaction is now on the server.");
        }
        router.back();
      } catch {
        showError("Error", "Failed to save transaction");
        setIsSaving(false);
      }
      return;
    }

    // Batch Save — include current row when it is complete so count matches "Save All" label
    setIsSaving(true);
    try {
      const numAmount = parseSMEAmountText(amount);
      const formComplete =
        numAmount !== null &&
        numAmount > 0 &&
        description.trim().length > 0 &&
        selectedCategory.length > 0;
      if (formComplete) {
        const vatAmount = calculateVAT(numAmount, vatApplicable);
        const item: Omit<DraftSMETransaction, "tempId"> = {
          type: txType,
          amount: numAmount,
          description: description.trim(),
          category: selectedCategory,
          transactionDate,
          paymentMethod,
          vatApplicable,
          vatAmount,
          notes: notes.trim() || null,
        };
        useSMELedgerStore.getState().addToDraftBatch(item);
        useSMELedgerStore.getState().setLastUsedType(txType);
        if (selectedCategory) useSMELedgerStore.getState().setLastUsedCategory(selectedCategory);
        if (paymentMethod) useSMELedgerStore.getState().setLastUsedPaymentMethod(paymentMethod);
        setAmount("");
        setDescription("");
        setNotes("");
      }

      const result = await sme.submitBatchTransactions();
      if (result.success) {
        showInfo("Saved Locally", `${result.count} transactions added to sync queue`);
        setIsSaving(false);
        router.back();
        if (result.mutationIds.length > 0) {
          const synced = await sme.syncBatch(result.mutationIds);
          if (synced) showInfo("Sync Complete", "Transactions are now on the server.");
        }
      } else if (result.count > 0) {
        setIsSaving(false);
        showInfo(
          "Partial save",
          `${result.count} transaction(s) queued; remaining drafts are still in your list.`,
        );
        if (result.mutationIds.length > 0) {
          const synced = await sme.syncBatch(result.mutationIds);
          if (!synced) {
            showError("Sync pending", "Queued items will retry when sync is available.");
          } else {
            showInfo("Sync Complete", "Queued transactions are on the server.");
          }
        }
      } else {
        setIsSaving(false);
      }
    } catch {
      showError("Error", "Failed to save transactions");
      setIsSaving(false);
    }
  };

  const totalExpenses = useMemo(
    () => draftItems.filter((d) => d.type === "expense").reduce((s, d) => s + d.amount, 0),
    [draftItems]
  );
  const totalIncome = useMemo(
    () => draftItems.filter((d) => d.type === "income").reduce((s, d) => s + d.amount, 0),
    [draftItems]
  );

  const renderDraftItem = useCallback(
    ({ item }: { item: DraftSMETransaction }) => (
      <View style={styles.draftItem}>
        <View style={styles.draftItemLeft}>
          <Text style={styles.draftItemCategory} numberOfLines={1}>
            {item.category}
          </Text>
          <Text style={styles.draftItemDesc} numberOfLines={1}>
            {item.description}
          </Text>
          <View style={styles.draftItemMeta}>
            <Text
              style={[
                styles.draftItemType,
                item.type === "income" ? styles.draftItemTypeIncome : styles.draftItemTypeExpense,
              ]}
            >
              {item.type === "income" ? "Income" : "Expense"}
            </Text>
            {item.paymentMethod && (
              <>
                <Text style={styles.draftItemDot}>·</Text>
                <Text style={styles.draftItemPayment}>{PAYMENT_METHOD_LABELS[item.paymentMethod]}</Text>
              </>
            )}
            {item.vatApplicable && (
              <>
                <Text style={styles.draftItemDot}>·</Text>
                <Text style={styles.draftItemVAT}>VAT</Text>
              </>
            )}
          </View>
        </View>
        <View style={styles.draftItemRight}>
          <Text
            style={[
              styles.draftItemAmount,
              item.type === "income" ? styles.draftItemAmountIncome : styles.draftItemAmountExpense,
            ]}
          >
            {item.type === "income" ? "+" : "-"}₵{formatCurrency(item.amount)}
          </Text>
          <Pressable
            onPress={() => handleEditDraft(item.tempId)}
            style={styles.removeBtn}
            hitSlop={8}
            accessibilityLabel={`Edit ${item.description}`}
            accessibilityRole="button"
          >
            <Pencil size={14} color="#6EE7B7" />
          </Pressable>
          <Pressable
            onPress={() => handleRemoveItem(item.tempId)}
            style={styles.removeBtn}
            hitSlop={8}
            accessibilityLabel={`Remove ${item.description}`}
            accessibilityRole="button"
          >
            <X size={14} color="#94a3b8" />
          </Pressable>
        </View>
      </View>
    ),
    [handleEditDraft, handleRemoveItem]
  );

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <Stack.Screen options={{
        title: (isEditing
            ? editingDraft ? "Edit Draft" : "Edit Transaction"
            : draftItems.length > 0
              ? `Batch · ${draftItems.length} items`
              : "New Transaction"),
        headerLargeTitle: false,
        headerBackButtonDisplayMode: "minimal",
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>{[
<Pressable
            key="save"
            onPress={handleSaveAll}
            hitSlop={12}
            disabled={isSaving || (isEditing && !editTransaction && !editingDraft)}
            accessibilityRole="button"
            accessibilityLabel="Save transactions"
            className={`w-11 h-11 rounded-full items-center justify-center ${isSaving ? "bg-slate-700" : "bg-emerald-500"}`}
          >
            <Check color={isSaving ? "#94A3B8" : "#020617"} size={22} strokeWidth={2.5} />
          </Pressable>
          ]}</View>
        ),
      }} />

      <KeyboardCenteringScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: 10 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" {...headerScrollIndicator}
      >
        <View style={{ height: insets.top + (DEFAULT_STANDARD_HEIGHT || 64) }} />

        {/* Hidden once the form was opened from a suggestion: the user has already acted on it. */}
        {!isEditing && Object.keys(prefill).length === 0 ? (
          <View style={{ paddingHorizontal: 20, marginBottom: 8 }}>
            <SmeTaskSuggestion type={txType} excludeDescription={description} />
          </View>
        ) : null}

        {isEditing && !editTransaction && !editingDraft ? (
          <View accessibilityRole="alert" style={styles.editUnavailable}>
            <Text style={styles.editUnavailableTitle}>
              {editState === "loading" ? "Loading transaction…" : "Transaction unavailable"}
            </Text>
            {editState !== "loading" ? (
              <Text style={styles.editUnavailableBody}>
                This edit can’t be saved as a new transaction. Return to the ledger, refresh, and open the transaction again.
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Type Toggle */}
        <View style={styles.typeToggle} className="mb-4">
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ selected: txType === "income" }}
            accessibilityLabel="Income transaction"
            style={[styles.typePill, txType === "income" && styles.typePillIncome]}
            onPress={() => {
              setTxType("income");
              setCategory("");
              setVatApplicable(true);
            }}
          >
            <ArrowUpRight color={txType === "income" ? "#10B981" : "#6B7280"} size={18} />
            <Text style={[styles.typeText, txType === "income" && styles.typeTextActive]}>
              Income
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ selected: txType === "expense" }}
            accessibilityLabel="Expense transaction"
            style={[styles.typePill, txType === "expense" && styles.typePillExpense]}
            onPress={() => {
              setTxType("expense");
              setCategory("");
              setVatApplicable(false);
            }}
          >
            <ArrowDownRight color={txType === "expense" ? "#EF4444" : "#6B7280"} size={18} />
            <Text style={[styles.typeText, txType === "expense" && styles.typeTextExpense]}>
              Expense
            </Text>
          </Pressable>
        </View>

        {/* Amount */}
        <AppTextField
          ref={amountInputRef}
          label="Amount (GH₵)"
          placeholder="0.00"
          keyboardType="decimal-pad"
          value={amount}
          onChangeText={(t) => {
            setAmount(t);
            if (formError) setFormError(null);
          }}
          returnKeyType="done"
        />
        {vatPreview && vatApplicable && (
          <Text style={styles.vatPreview} className="mt-1 ml-1 mb-4">
            Includes GH₵{vatPreview.vat.toFixed(2)} VAT (net: GH₵{vatPreview.net.toFixed(2)})
          </Text>
        )}

        {/* Description */}
        <View className="mt-4">
          <AppTextField
            label="Description"
            placeholder={txType === "income" ? "e.g. Daily sales" : "e.g. Market supplies"}
            value={description}
            onChangeText={(t) => {
              setDescription(t);
              if (formError) setFormError(null);
            }}
            returnKeyType="done"
          />
        </View>

        {/* Category */}
        <View className="mt-6">
          <Text style={styles.label}>Category</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Category, ${selectedCategory || "none selected"}`}
            style={styles.dialogCategoryItem}
            className="mt-2"
            onPress={() => setShowCategoryPicker(true)}
          >
            <Text style={styles.dialogCategoryText}>
              {selectedCategory || "Select a category"}
            </Text>
          </Pressable>
        </View>

        {/* Date */}
        <View className="mt-6">
          <Text style={styles.label}>Date</Text>
          <NativeDateSelection
            value={selectedMoment.toDate()}
            onChange={(date) => handleCalendarChange(moment(date))}
            minimumDate={calendarBounds.minDate.toDate()}
            maximumDate={calendarBounds.maxDate.toDate()}
          />
        </View>

        <AppDialog
          visible={showCategoryPicker}
          onOpenChange={setShowCategoryPicker}
          title="Select Category"
          description={`Choose a category for this ${txType}.`}
          primaryLabel="Close"
          onPrimary={() => setShowCategoryPicker(false)}
        >
          <View className="gap-2">
            {availableCategories.map((cat) => (
              <Pressable
                key={cat}
                accessibilityRole="radio"
                accessibilityState={{ selected: selectedCategory === cat }}
                accessibilityLabel={`${cat}${selectedCategory === cat ? ", selected" : ""}`}
                style={[
                  styles.dialogCategoryItem,
                  selectedCategory === cat && styles.dialogCategoryItemActive
                ]}
                onPress={() => {
                  setCategory(cat);
                  setShowCategoryPicker(false);
                  if (formError) setFormError(null);
                  void Haptics.selectionAsync();
                }}
              >
                <Text style={[
                  styles.dialogCategoryText,
                  selectedCategory === cat && styles.dialogCategoryTextActive
                ]}>
                  {cat}
                </Text>
                {selectedCategory === cat && (
                  <Check size={18} color="#10B981" />
                )}
              </Pressable>
            ))}
          </View>
        </AppDialog>

        {/* Payment Method */}
        <View className="mt-6">
          <Text style={styles.label}>Payment Method</Text>
          <View className="mt-2">
            <PaymentMethodSelect
              accessibilityLabel="Payment method"
              value={paymentMethod}
              placeholder="Select a payment method"
              options={PAYMENT_METHODS.map((m) => ({ id: m, label: PAYMENT_METHOD_LABELS[m] }))}
              onSelect={(id) => setPaymentMethod(id as PaymentMethod)}
            />
          </View>
        </View>

        {/* VAT Toggle */}
        <View className="mt-6 flex-row justify-between items-center border-t border-white/10 pt-6">
          <View>
            <Text style={styles.label}>VAT Applicable (20%)</Text>
            <Text style={styles.hint}>
              Under Act 1151 — 20% unified rate
            </Text>
          </View>
          <Switch
            accessibilityLabel="VAT applicable to this transaction"
            value={vatApplicable}
            onValueChange={setVatApplicable}
            trackColor={{ false: "#374151", true: "#10B981" }}
            thumbColor="white"
          />
        </View>

        {/* Notes */}
        {editTransaction ? (
          <View className="mt-6">
            <AppTextField
              label="Correction reason (required)"
              placeholder="Explain what changed..."
              value={auditReason}
              onChangeText={setAuditReason}
              multiline
              numberOfLines={2}
              inputClassName="min-h-[80px] py-3"
              accessibilityLabel="Reason for correcting this transaction"
              returnKeyType="done"
            />
            <Text style={styles.hint}>
              This reason and the before-and-after values will be kept in the ledger history.
            </Text>
          </View>
        ) : null}

        <View className="mt-6">
          <AppTextField
            label="Notes (optional)"
            placeholder="Add a note..."
            value={notes}
            onChangeText={setNotes}
            multiline
            numberOfLines={2}
            inputClassName="min-h-[80px] py-3"
            returnKeyType="done"
            onSubmitEditing={handleAddToList}
          />
        </View>

        {formError ? (
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.errorText}>{formError}</Text>
        ) : null}

        {/* Buttons Section */}
        <View className="mt-8 gap-4">
          {!isEditing && draftItems.length > 0 ? (
            <Pressable
              onPress={() => router.push("/sme/scan-receipt")}
              accessibilityRole="button"
              accessibilityLabel="Scan another receipt into this batch"
              className="flex-row items-center justify-center gap-2 py-4 rounded-2xl bg-slate-800/80 border border-slate-700/50"
            >
              <Plus size={18} color="#10B981" />
              <Text className="text-emerald-400 font-bold text-base">Scan another receipt</Text>
            </Pressable>
          ) : null}
          {!isEditing && (
            <Pressable
              onPress={handleAddToList}
              className="flex-row items-center justify-center gap-2 py-4 rounded-2xl bg-slate-800/80 border border-slate-700/50 active:bg-slate-700/80"
            >
              <Plus size={18} color="#10B981" />
              <Text className="text-emerald-400 font-bold text-base">Add Another...</Text>
            </Pressable>
          )}

          <PrimaryButton
            loading={isSaving}
            onPress={handleSaveAll}
          >
            <Text className="text-slate-900 font-bold text-base">
              {editTransaction
                ? "Update Transaction"
                : editingDraft
                  ? "Save Draft Changes"
                : draftItems.length > 0
                  ? `Save All (${draftItems.length + (amount && description && selectedCategory ? 1 : 0)})`
                  : "Save Transaction"}
            </Text>
          </PrimaryButton>
        </View>

        {/* Draft List */}
        {!isEditing && draftItems.length > 0 && (
          <View style={styles.listSection}>
            <View style={styles.listHeader}>
              <Text style={styles.listHeaderTitle}>Added ({draftItems.length})</Text>
            </View>

            <FlatList
              data={draftItems}
              keyExtractor={(item) => item.tempId}
              renderItem={renderDraftItem}
              style={styles.draftList}
              showsVerticalScrollIndicator={false}
              scrollEnabled={false}
            />

            {/* Totals */}
            <View style={styles.totalRow}>
              {totalExpenses > 0 && (
                <View style={styles.totalItem}>
                  <Text style={styles.totalLabel}>Expenses</Text>
                  <Text style={styles.totalExpense}>-₵{formatCurrency(totalExpenses)}</Text>
                </View>
              )}
              {totalIncome > 0 && (
                <View style={styles.totalItem}>
                  <Text style={styles.totalLabel}>Income</Text>
                  <Text style={styles.totalIncome}>+₵{formatCurrency(totalIncome)}</Text>
                </View>
              )}
            </View>
          </View>
        )}

      </KeyboardCenteringScrollView>


    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  editUnavailable: {
    marginBottom: 16,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.35)",
    backgroundColor: "rgba(120, 53, 15, 0.18)",
    gap: 6,
  },
  editUnavailableTitle: {
    color: "#FDE68A",
    fontSize: 15,
    fontWeight: "700",
  },
  editUnavailableBody: {
    color: "#CBD5E1",
    fontSize: 13,
    lineHeight: 19,
  },
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 60,
    gap: 12,
  },
  typeToggle: {
    flexDirection: "row",
    gap: 12,
  },
  typePill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  typePillIncome: {
    backgroundColor: "rgba(16,185,129,0.15)",
  },
  typePillExpense: {
    backgroundColor: "rgba(239,68,68,0.15)",
  },
  typeText: {
    color: "#6B7280",
    fontSize: 15,
    fontWeight: "500",
  },
  typeTextActive: {
    color: "#10B981",
  },
  typeTextExpense: {
    color: "#EF4444",
  },
  label: {
    color: "#9CA3AF",
    fontSize: 13,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  vatPreview: {
    color: "#F59E0B",
    fontSize: 13,
    marginTop: 8,
  },
  hint: {
    color: "#4B5563",
    fontSize: 12,
    marginTop: 4,
  },
  methodRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  methodPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  methodPillActive: {
    backgroundColor: "rgba(59,130,246,0.2)",
  },
  methodText: {
    color: "#9CA3AF",
    fontSize: 13,
    fontWeight: "500",
  },
  methodTextActive: {
    color: "#3B82F6",
  },
  errorText: {
    color: "#f87171",
    fontSize: 13,
    textAlign: "center",
    marginTop: 4,
  },
  listSection: {
    marginTop: 32,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.05)",
    paddingTop: 24,
  },
  listHeader: {
    marginBottom: 16,
  },
  listHeaderTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  draftList: {},
  draftItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(148, 163, 184, 0.1)",
  },
  draftItemLeft: {
    flex: 1,
    minWidth: 0,
  },
  draftItemCategory: {
    fontSize: 14,
    fontWeight: "600",
    color: "#e2e8f0",
  },
  draftItemDesc: {
    fontSize: 13,
    color: "#94a3b8",
    marginTop: 2,
  },
  draftItemMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  draftItemType: {
    fontSize: 11,
    fontWeight: "600",
  },
  draftItemTypeIncome: {
    color: "#10b981",
  },
  draftItemTypeExpense: {
    color: "#ef4444",
  },
  draftItemDot: {
    fontSize: 11,
    color: "#475569",
  },
  draftItemPayment: {
    fontSize: 11,
    color: "#64748b",
  },
  draftItemVAT: {
    fontSize: 11,
    color: "#f59e0b",
  },
  draftItemRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginLeft: 8,
  },
  draftItemAmount: {
    fontSize: 14,
    fontWeight: "700",
  },
  draftItemAmountIncome: {
    color: "#10b981",
  },
  draftItemAmountExpense: {
    color: "#f87171",
  },
  removeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(148, 163, 184, 0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  totalRow: {
    flexDirection: "row",
    gap: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(148, 163, 184, 0.2)",
    marginTop: 4,
  },
  totalItem: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#94a3b8",
  },
  totalExpense: {
    fontSize: 14,
    fontWeight: "700",
    color: "#f87171",
  },
  totalIncome: {
    fontSize: 14,
    fontWeight: "700",
    color: "#10b981",
  },
  dialogCategoryItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.03)",
    marginBottom: 4,
  },
  dialogCategoryItemActive: {
    backgroundColor: "rgba(16,185,129,0.08)",
    borderColor: "rgba(16,185,129,0.2)",
    borderWidth: 1,
  },
  dialogCategoryText: {
    color: "#94A3B8",
    fontSize: 16,
    fontWeight: "500",
  },
  dialogCategoryTextActive: {
    color: "#F1F5F9",
    fontWeight: "600",
  },
});
