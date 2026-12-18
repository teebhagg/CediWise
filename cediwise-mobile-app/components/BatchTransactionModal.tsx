import * as Haptics from 'expo-haptics';
import { X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { Card } from '@/components/Card';
import { CustomBottomSheet } from '@/components/common/CustomBottomSheet';
import { ExpenseCategorySelect } from '@/components/features/expenses/ExpenseCategorySelect';
import { NativeDateSelection } from '@/components/common/NativeDateSelection';
import { Pressable } from '@/components/PlatformPressable';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SecondaryButton } from '@/components/SecondaryButton';
import { useBudgetStore } from '@/stores/budgetStore';
import type {
  BudgetBucket,
  BudgetCategory,
  BudgetTransaction,
  DraftBudgetTransaction,
} from '@/types/budget';
import {
  describeUnsavedExpenses,
  isSameDay,
  parseExpenseAmount,
  parseLocalDate,
  rankExpenseCategories,
} from '@/utils/expenseEntry';
import { resolveDraftCategoryName } from '@/utils/expenseEntryDraft';
import { formatCurrency } from '@/utils/formatCurrency';

type Props = {
  visible: boolean;
  accountId?: string | null;
  categories: BudgetCategory[];
  cycleId?: string;
  initialBucket?: BudgetBucket;
  onClose: () => void;
  onSubmitAll: () => Promise<void>;
  /** Edit this saved expense instead of adding new ones. */
  editing?: BudgetTransaction | null;
  onUpdate?: (id: string, update: ExpenseUpdate) => Promise<void>;
};

export type ExpenseUpdate = {
  amount: number;
  note?: string;
  bucket: BudgetBucket;
  categoryId: string | null;
  occurredAt: string;
};

/** Add one expense or several, or edit a saved one. */
export function BatchTransactionModal(props: Props) {
  const userId = useBudgetStore((s) => s.userId);
  const accountId = props.accountId !== undefined ? props.accountId : userId;
  return props.visible || props.editing ? (
    <VisibleBatchTransactionModal key={`${accountId ?? 'signed-out'}:${props.editing?.id ?? 'new'}`} {...props} />
  ) : null;
}

function VisibleBatchTransactionModal({
  categories,
  accountId,
  cycleId: activeCycleId,
  initialBucket,
  onClose,
  onSubmitAll,
  editing,
  onUpdate,
}: Omit<Props, 'visible'>) {
  const { fontScale } = useWindowDimensions();
  const stackFooterButtons = fontScale >= 1.2;
  const storedDrafts = useBudgetStore((s) => s.draftBatchTransactions);
  const draftUserId = useBudgetStore((s) => s.userId);
  const expectedBatchUserId = accountId !== undefined
    ? accountId ?? undefined
    : draftUserId ?? undefined;
  const accountMatchesStore = accountId === undefined || accountId === draftUserId;
  const draftItems = editing || !accountMatchesStore ? [] : storedDrafts;
  const clearDraftBatch = useBudgetStore((s) => s.clearDraftBatch);
  const draftBatchReady = useBudgetStore((s) => s.draftBatchReady);
  const draftBatchError = useBudgetStore((s) => s.draftBatchError);
  const budgetState = useBudgetStore((s) => s.state);

  const [amount, setAmount] = useState(editing ? String(editing.amount) : '');
  const [note, setNote] = useState(editing?.note ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(editing?.categoryId ?? null);
  const [date, setDate] = useState(() =>
    editing ? new Date(editing.occurredAt) : new Date(),
  );
  const [formError, setFormError] = useState<string | undefined>();
  const [isSaving, setIsSaving] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const draftCommitInFlightRef = useRef(false);
  const saveInFlightRef = useRef(false);
  const amountInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Open ready to type; wait for the sheet to finish presenting.
  useEffect(() => {
    const timer = setTimeout(() => amountInputRef.current?.focus(), 450);
    return () => clearTimeout(timer);
  }, []);

  // An older expense is edited against the categories of its own cycle.
  const editingDraft = draftItems.find((item) => item.tempId === editingItemId);
  const editingCycleId = editing?.cycleId;
  const editingDraftCycleId = editingDraft?.cycleId;
  const cycleId = editingCycleId ?? editingDraftCycleId ?? activeCycleId ?? categories[0]?.cycleId;
  const sheetCategories = useMemo(
    () =>
      editingCycleId
        ? (budgetState?.categories ?? []).filter((c) => c.cycleId === editingCycleId)
        : editingDraftCycleId
          ? (budgetState?.categories ?? []).filter((c) => c.cycleId === editingDraftCycleId)
          : categories,
    [budgetState?.categories, categories, editingCycleId, editingDraftCycleId],
  );

  // Ranked once per budget change, so chips don't move while one is being chosen.
  const choices = useMemo(
    () =>
      rankExpenseCategories(
        sheetCategories,
        budgetState?.transactions ?? [],
        editing?.bucket ?? initialBucket,
      ),
    [budgetState?.transactions, editing?.bucket, initialBucket, sheetCategories],
  );
  // An expense stays in its cycle, so days before the cycle aren't offered.
  const cycle = budgetState?.cycles.find((c) => c.id === cycleId);
  const original = editing ? new Date(editing.occurredAt) : undefined;
  const cycleStart = cycle ? parseLocalDate(cycle.startDate) : undefined;
  const cycleEnd = cycle ? parseLocalDate(cycle.endDate) : undefined;
  const minimumDate =
    original && cycleStart && original < cycleStart ? original : cycleStart;
  const now = new Date();
  const maximumDate = original && original > now
    ? original
    : cycleEnd && cycleEnd < now
      ? cycleEnd
      : now;

  const hasFormInput = editing
    ? amount !== String(editing.amount) ||
      note !== (editing.note ?? '') ||
      categoryId !== (editing.categoryId ?? null) ||
      date.getTime() !== original!.getTime()
    : amount.trim().length > 0 || note.trim().length > 0;
  const committedDraftIds = useMemo(
    () => new Set((budgetState?.transactions ?? []).map((transaction) => transaction.id)),
    [budgetState?.transactions],
  );
  const unsavedDraftCount = draftItems.filter((item) => !committedDraftIds.has(item.tempId)).length;
  const hasUnsavedWork = unsavedDraftCount > 0 || hasFormInput;

  const resetForm = () => {
    setAmount('');
    setNote('');
    setEditingItemId(null);
    setFormError(undefined);
  };

  /** The form as an expense, or null after saying what is missing. */
  const readForm = (): Omit<DraftBudgetTransaction, 'tempId'> | null => {
    const parsed = parseExpenseAmount(amount);
    if (parsed === null) {
      setFormError('Enter an amount above zero');
      amountInputRef.current?.focus();
      return null;
    }
    const category = choices.find((c) => c.id === categoryId);
    // An edited expense may keep having no category.
    const mayBeUncategorised =
      choices.length === 0 ||
      (editing && !editing.categoryId) ||
      (editingDraft && !editingDraft.categoryId);
    if (!category && !mayBeUncategorised) {
      setFormError('Choose a category');
      return null;
    }
    const unchangedDay = original && isSameDay(date, original);
    return {
      cycleId: editingDraft?.cycleId ?? activeCycleId ?? cycleId,
      bucket: category?.bucket ?? editing?.bucket ?? initialBucket ?? 'needs',
      categoryId: category?.id ?? null,
      amount: parsed,
      note: note.trim() || null,
      occurredAt: unchangedDay
        ? editing!.occurredAt
        : (isSameDay(date, new Date()) ? new Date() : date).toISOString(),
    };
  };

  /** Moves the form into the list. Category and date stay for the next entry. */
  const commitForm = async (): Promise<boolean> => {
    if (draftCommitInFlightRef.current) return false;
    draftCommitInFlightRef.current = true;
    try {
      if (!accountMatchesStore || !draftBatchReady) {
        setFormError(draftBatchError ?? "Expense drafts are still loading. Try again shortly.");
        return false;
      }
      const item = readForm();
      if (!item) return false;
      const store = useBudgetStore.getState();
      try {
        if (editingItemId) await store.updateDraftBatchItem(editingItemId, item, expectedBatchUserId);
        else await store.addToDraftBatch(item, expectedBatchUserId);
        resetForm();
        return true;
      } catch {
        setFormError("Couldn't save this draft on your device. Your form is still here; try again.");
        return false;
      }
    } finally {
      draftCommitInFlightRef.current = false;
    }
  };

  const saveEdit = async () => {
    const item = readForm();
    if (!item || !editing) return;
    setIsSaving(true);
    try {
      await onUpdate?.(editing.id, {
        ...item,
        note: item.note ?? undefined,
        categoryId: item.categoryId ?? null,
        occurredAt: item.occurredAt!,
      });
    } catch {
      setFormError("Couldn't save. Your changes are still here, so try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddAnother = async () => {
    if (!(await commitForm())) return;
    void Haptics.selectionAsync().catch(() => undefined);
    amountInputRef.current?.focus();
  };

  const handleSave = async () => {
    if (isSaving || saveInFlightRef.current) return;
    saveInFlightRef.current = true;
    if (editing) {
      try {
        await saveEdit();
      } finally {
        saveInFlightRef.current = false;
      }
      return;
    }
    try {
      // Whatever is typed counts; an untouched form just saves the list.
      if ((hasFormInput || draftItems.length === 0) && !(await commitForm())) return;
      setIsSaving(true);
      let failed = false;
      try {
        await onSubmitAll();
      } catch {
        failed = true;
      } finally {
        setIsSaving(false);
      }
      // Toasts sit behind the sheet, so a failure has to be shown here.
      if (failed || useBudgetStore.getState().getDraftBatchTransactions().length > 0) {
        setFormError("Couldn't save. Your entries are still here, so try again.");
      }
    } finally {
      saveInFlightRef.current = false;
    }
  };

  const handleRemoveItem = async (tempId: string) => {
    if (isSaving || saveInFlightRef.current) return;
    try {
      await useBudgetStore.getState().removeFromDraftBatch(
        tempId,
        expectedBatchUserId,
      );
      if (tempId === editingItemId) resetForm();
    } catch {
      setFormError("Couldn't remove this draft from your device. Try again.");
    }
  };

  const handleEditDraftItem = (item: DraftBudgetTransaction) => {
    if (isSaving || saveInFlightRef.current) return;
    if (committedDraftIds.has(item.tempId)) {
      setFormError("This expense is already saved on this device. Retry saving it to sync.");
      return;
    }
    setAmount(String(item.amount));
    setNote(item.note ?? '');
    setCategoryId(item.categoryId ?? null);
    setDate(item.occurredAt ? new Date(item.occurredAt) : new Date());
    setEditingItemId(item.tempId);
    setFormError(undefined);
    amountInputRef.current?.focus();
  };

  const requestClose = () => {
    if (isSaving || saveInFlightRef.current) return;
    if (!hasUnsavedWork) {
      onClose();
      return;
    }
    Alert.alert(
      editing
        ? 'Discard your changes?'
        : unsavedDraftCount > 0
          ? 'Discard unsaved expenses?'
          : 'Discard this expense?',
      editing
        ? 'Your changes have not been saved.'
        : describeUnsavedExpenses(unsavedDraftCount),
      [
        { text: 'Keep editing', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => {
            if (editing) {
              onClose();
              return;
            }
            void clearDraftBatch(expectedBatchUserId)
              .then(onClose)
              .catch(() => {
                setFormError("Couldn't clear saved drafts from your device. They were kept.");
              });
          },
        },
      ],
      { cancelable: true },
    );
  };

  const totalAmount = draftItems.reduce((sum, item) => sum + item.amount, 0);
  const pendingCount = draftItems.length + (hasFormInput && !editingItemId ? 1 : 0);
  const hasCommittedDraft = draftItems.some((item) => committedDraftIds.has(item.tempId));
  const saveLabel = editing
    ? 'Save changes'
    : hasCommittedDraft
      ? `Retry ${pendingCount} expense${pendingCount === 1 ? '' : 's'}`
      : pendingCount > 1
      ? `Save ${pendingCount} expenses`
      : 'Save expense';

  return (
    <CustomBottomSheet
      isOpen
      scrollable={false}
      iosFormSheet
      interactiveDismissDisabled={hasUnsavedWork}
      onOpenChange={(open) => {
        if (!open) requestClose();
      }}
      title={editing || editingItemId ? 'Edit expense' : 'Add expense'}
      initialDetent="large"
    >
      <View style={styles.sheetContent}>
        <ScrollView
          style={styles.formScroll}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.amountWrap}>
            <Text style={styles.currencyPrefix}>₵</Text>
            <TextInput
              ref={amountInputRef}
              style={styles.amountInput}
              value={amount}
              onChangeText={(t) => {
                setAmount(t);
                if (formError) setFormError(undefined);
              }}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor="#475569"
              accessibilityLabel="Amount in cedis"
            />
          </View>

          <View style={styles.section}>
            {choices.length > 0 ? (
              <ExpenseCategorySelect
                choices={choices}
                value={categoryId}
                onSelect={(id) => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  setCategoryId(id);
                  setFormError(undefined);
                }}
              />
            ) : (
              <Text style={styles.hint}>
                No categories yet. This will be saved as uncategorised.
              </Text>
            )}
          </View>

          <TextInput
            style={styles.noteInput}
            value={note}
            onChangeText={setNote}
            placeholder="Note (optional)"
            placeholderTextColor="#475569"
            returnKeyType="done"
            accessibilityLabel="Note"
          />

          <NativeDateSelection
            value={date}
            onChange={setDate}
            minimumDate={minimumDate}
            maximumDate={maximumDate}
          />

          {draftItems.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Expenses in this batch</Text>
              {draftItems.map((item) => (
                <Pressable
                  key={item.tempId}
                  onPress={() => handleEditDraftItem(item)}
                  disabled={committedDraftIds.has(item.tempId) || isSaving}
                >
                  <Card
                    padding="sm"
                    className={`flex-row items-center justify-between ${editingItemId === item.tempId ? 'border-emerald-500/70' : ''}`}
                  >
                    <View style={styles.draftItemLeft}>
                      <Text style={styles.draftItemCategory} numberOfLines={1}>
                        {resolveDraftCategoryName(item, budgetState?.categories ?? [])}
                      </Text>
                      <Text style={styles.chipDetail} numberOfLines={1}>
                        {committedDraftIds.has(item.tempId)
                          ? 'Saved on this device · retry to finish'
                          : [
                          item.occurredAt
                            ? new Date(item.occurredAt).toLocaleDateString('en-GB', {
                                day: 'numeric',
                                month: 'short',
                              })
                            : null,
                          item.note,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </View>
                    <View style={styles.draftItemRight}>
                      <Text style={styles.draftItemAmount}>₵{formatCurrency(item.amount)}</Text>
                      {committedDraftIds.has(item.tempId) ? null : (
                        <Pressable
                          onPress={() => handleRemoveItem(item.tempId)}
                          disabled={isSaving}
                          style={styles.removeBtn}
                          hitSlop={8}
                          accessibilityLabel="Remove expense"
                          accessibilityRole="button"
                        >
                          <X size={14} color="#94a3b8" />
                        </Pressable>
                      )}
                    </View>
                  </Card>
                </Pressable>
              ))}
            </View>
          ) : null}
        </ScrollView>

        {/* Pinned, so errors, the running total and Save stay above the keyboard. */}
        <View style={styles.footer}>
          {formError ? (
            <Text style={styles.errorText} accessibilityLiveRegion="polite">
              {formError}
            </Text>
          ) : draftItems.length > 0 ? (
            <Text style={styles.hint}>
              {draftItems.length} added · ₵{formatCurrency(totalAmount)}
            </Text>
          ) : null}
          <View style={[styles.footerButtons, stackFooterButtons && styles.footerButtonsStacked]}>
            {editing ? null : (
              <View style={[styles.footerSecondary, stackFooterButtons && styles.footerButtonStacked]}>
                <SecondaryButton
                  onPress={handleAddAnother}
                  disabled={isSaving}
                  className="w-full"
                  accessibilityLabel={editingItemId ? 'Update expense' : 'Add another expense'}
                >
                  {editingItemId ? 'Update' : 'Add another'}
                </SecondaryButton>
              </View>
            )}
            <View style={[styles.footerPrimary, stackFooterButtons && styles.footerButtonStacked]}>
              <PrimaryButton
                onPress={handleSave}
                disabled={isSaving}
                loading={isSaving}
                className="w-full"
                accessibilityLabel={saveLabel}
              >
                {saveLabel}
              </PrimaryButton>
            </View>
          </View>
        </View>
      </View>
    </CustomBottomSheet>
  );
}

const styles = StyleSheet.create({
  sheetContent: {
    flex: 1,
    minHeight: 0,
    // Non-scrolling sheets get no side padding from CustomBottomSheet.
    paddingHorizontal: 24,
  },
  formScroll: { flex: 1, minHeight: 0 },
  container: { gap: 16, paddingBottom: 12 },
  section: { gap: 8 },
  sectionLabel: { fontSize: 13, fontFamily: 'Figtree-Medium', color: '#94a3b8' },
  amountWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 16,
    minHeight: 64,
    gap: 8,
  },
  currencyPrefix: { fontSize: 24, fontWeight: '600', color: '#64748b' },
  amountInput: {
    flex: 1,
    fontSize: 30,
    fontWeight: '700',
    color: '#f1f5f9',
    paddingVertical: 0,
  },
  chipDetail: { fontSize: 12, fontFamily: 'Figtree-Regular', color: '#94a3b8' },
  noteInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: '#f1f5f9',
    minHeight: 48,
  },
  footer: {
    gap: 8,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(148,163,184,0.18)',
  },
  footerButtons: { flexDirection: 'row', gap: 10 },
  footerButtonsStacked: { flexDirection: 'column' },
  footerButtonStacked: { flex: 0, width: '100%' },
  footerSecondary: { flex: 1 },
  footerPrimary: { flex: 1.4 },
  hint: {
    fontSize: 13,
    fontFamily: 'Figtree-Regular',
    color: '#94a3b8',
    textAlign: 'center',
  },
  errorText: { color: '#f87171', fontSize: 13, textAlign: 'center' },
  draftItemLeft: { flex: 1, minWidth: 0, paddingLeft: 10 },
  draftItemCategory: { fontSize: 14, fontWeight: '600', color: '#e2e8f0' },
  draftItemRight: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 8 },
  draftItemAmount: { fontSize: 14, fontWeight: '700', color: '#f87171' },
  removeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(148, 163, 184, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
