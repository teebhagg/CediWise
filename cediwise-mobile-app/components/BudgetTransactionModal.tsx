import * as Haptics from 'expo-haptics';
import { History, ReceiptText } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useKeyboardState } from "react-native-keyboard-controller";
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";


import type { BudgetBucket, BudgetCategory, BudgetTransaction } from '../types/budget';
import { reconcileBudgetCategorySelection } from '../utils/budgetCategorySelection';
import { getExpenseFormActionLayout } from './expenseFormActionLayout';
import { AppDialog } from './AppDialog';
import { AppTextField } from './AppTextField';
import { PrimaryButton } from './PrimaryButton';
import { ButtonText } from './ButtonText';
import { toUserFacingMessage } from '@/utils/plainErrorMessage';

type Props = {
  visible: boolean;
  categories: BudgetCategory[];
  preservedCategory?: BudgetCategory | null;
  initialBucket?: BudgetBucket;
  /** When set, modal is in edit mode: prefills from this transaction and calls onUpdate on submit */
  initialTransaction?: BudgetTransaction | null;
  onClose: () => void;
  onSubmit: (payload: { amount: number; note?: string; bucket: BudgetBucket; categoryId?: string | null }) => void | Promise<void>;
  onUpdate?: (
    id: string,
    payload: { amount: number; note?: string; bucket: BudgetBucket; categoryId?: string | null; occurredAt: string }
  ) => void | Promise<void>;
};

export function BudgetTransactionModal({
  visible,
  categories,
  preservedCategory = null,
  initialBucket = 'needs',
  initialTransaction = null,
  onClose,
  onSubmit,
  onUpdate,
}: Props) {
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardState((keyboard) => keyboard.isVisible);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [bucket, setBucket] = useState<BudgetBucket>(initialBucket);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const bucketCategories = useMemo(
    () => categories.filter((c) => c.bucket === bucket && !c.isArchived),
    [bucket, categories]
  );

  const isEditMode = !!initialTransaction;
  const preservedUnavailableCategory = isEditMode && preservedCategory?.id === categoryId && preservedCategory.bucket === bucket &&
    !bucketCategories.some((category) => category.id === categoryId)
    ? preservedCategory
    : undefined;

  useEffect(() => {
    if (visible) {
      setError(undefined);
      if (initialTransaction) {
        setAmount(String(initialTransaction.amount));
        setNote(initialTransaction.note ?? '');
        setBucket(initialTransaction.bucket);
        setCategoryId(initialTransaction.categoryId ?? null);
      } else {
        setAmount('');
        setNote('');
        setBucket(initialBucket);
        setCategoryId(null);
      }
    }
  }, [visible, initialBucket, initialTransaction]);

  useEffect(() => {
    const next = reconcileBudgetCategorySelection(categoryId, bucketCategories.map((category) => category.id), {
      editing: isEditMode,
      selectFirstWhenMissing: true,
    });
    if (next !== categoryId) setCategoryId(next);
  }, [bucketCategories, isEditMode, categoryId]);

  const handleOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  const handleClose = async () => {
    try {
      await Haptics.selectionAsync();
    } catch {
      // ignore
    }
    onClose();
  };

  const handleBucketPress = async (next: BudgetBucket) => {
    try {
      await Haptics.selectionAsync();
    } catch {
      // ignore
    }
    if (next !== bucket) setCategoryId(null);
    setBucket(next);
  };

  const handleCategoryPress = async (id: string) => {
    try {
      await Haptics.selectionAsync();
    } catch {
      // ignore
    }
    setCategoryId(id);
  };

  const handleSubmit = async () => {
    const parsed = Number(amount);
    if (!amount || !Number.isFinite(parsed) || parsed <= 0) {
      setError('Enter a valid amount');
      return;
    }
    if (bucketCategories.length > 0 && !categoryId) {
      setError('Pick a category');
      return;
    }
    try {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      // ignore
    }
    setSaving(true);
    try {
      if (isEditMode && initialTransaction && onUpdate) {
        await onUpdate(initialTransaction.id, {
          amount: parsed,
          note: note.trim() ? note.trim() : undefined,
          bucket,
          categoryId,
          occurredAt: initialTransaction.occurredAt,
        });
      } else {
        await onSubmit({
          amount: parsed,
          note: note.trim() ? note.trim() : undefined,
          bucket,
          categoryId,
        });
      }
      onClose();
    } catch (e) {
      // Stay open so the typed expense is not lost.
      setError(toUserFacingMessage(e, 'Could not save. Try again.'));
    } finally {
      setSaving(false);
    }
  };


  const form = (
      <View className="gap-3">
        <View className="gap-1.5">
          <Text className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
            Bucket
          </Text>
          <View className="flex-row gap-2.5">
            {(['needs', 'wants', 'savings'] as const).map((b) => (
              <Pressable
                key={b}
                accessibilityRole="button"
                accessibilityState={{ selected: bucket === b }}
                onPress={() => handleBucketPress(b)}
                className={`px-3 py-2.5 rounded-full border ${bucket === b
                  ? 'bg-emerald-500/20 border-emerald-500/45'
                  : 'bg-slate-400/15 border-slate-400/25'
                  }`}
              >
                <Text
                  className={`text-[13px] ${bucket === b ? 'text-slate-50' : 'text-slate-300'}`}
                >
                  {b === 'needs' ? 'Needs' : b === 'wants' ? 'Wants' : 'Savings'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View className="gap-1.5">
          <Text className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
            Category
          </Text>
          <View className="flex-row flex-wrap gap-2.5">
            {bucketCategories.length === 0 && !preservedUnavailableCategory ? (
              <Text className="text-[13px] text-slate-400">No categories yet. You can still save this expense.</Text>
            ) : (
              <>
              {preservedUnavailableCategory ? (
                <View key={preservedUnavailableCategory.id} className="px-3 py-2.5 rounded-full border border-amber-500/40 bg-amber-500/10">
                  <Text className="text-[13px] text-amber-100">{preservedUnavailableCategory.name} ({preservedUnavailableCategory.isArchived ? 'archived' : 'past cycle'})</Text>
                </View>
              ) : null}
              {bucketCategories.map((c) => (
                <Pressable
                  key={c.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: categoryId === c.id }}
                  onPress={() => handleCategoryPress(c.id)}
                  className={`px-3 py-2.5 rounded-full border ${categoryId === c.id
                    ? 'bg-emerald-500/20 border-emerald-500/45'
                    : 'bg-slate-400/15 border-slate-400/25'
                    }`}
                >
                  <Text
                    className={`text-[13px] ${categoryId === c.id ? 'text-slate-50' : 'text-slate-300'}`}
                  >
                    {c.name}
                  </Text>
                </Pressable>
              ))}
              </>
            )}
          </View>
        </View>

        <AppTextField
          label="Amount (GHS)"
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="0.00"
          returnKeyType="done"
        />

        <AppTextField
          label="Note (optional)"
          value={note}
          onChangeText={setNote}
          placeholder="e.g. Groceries at Melcom"
          returnKeyType="done"
        />

        {error ? (
          <Text className="text-red-300 text-xs mt-1 text-center">{error}</Text>
        ) : null}
      </View>
  );

  const title = isEditMode ? 'Edit Expense' : 'Log Expense';
  const description = isEditMode ? 'Update bucket, category, amount or note.' : 'Pick a bucket and save. Category is optional if none exist yet.';
  const icon = isEditMode ? <History size={22} color="#10B981" /> : <ReceiptText size={22} color="#10B981" />;
  const actionButton = (
    <PrimaryButton onPress={handleSubmit} loading={saving} disabled={saving}>
      <ButtonText>{isEditMode ? 'Update' : 'Save'}</ButtonText>
    </PrimaryButton>
  );

  if (Platform.OS === 'android') {
    return (
      <Modal
        visible={visible}
        transparent
        animationType="none"
        onRequestClose={() => {
          if (!saving) handleOpenChange(false);
        }}
        statusBarTranslucent={false}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.65)' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close expense form"
            disabled={saving}
            onPress={() => handleOpenChange(false)}
            style={StyleSheet.absoluteFill}
          />
          {/* No KeyboardAvoidingView here: the Android window already resizes for the keyboard (adjustResize), and a height-based avoider shrinks the sheet a second time until it disappears. */}
          <View style={{ flex: 1, width: '100%', maxHeight: '92%' }}>
            <View style={{ flex: 1, maxHeight: '100%', backgroundColor: '#121621', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden', paddingBottom: Math.max(insets.bottom, 12) }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12, gap: 12 }}>
                {icon}
                <Text accessibilityRole="header" style={{ flex: 1, color: '#f8fafc', fontSize: 18, fontWeight: '700' }}>{title}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close expense form"
                  disabled={saving}
                  onPress={handleClose}
                  style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(71,85,105,0.65)' }}
                >
                  <Text style={{ color: '#e2e8f0', fontSize: 24, lineHeight: 28 }}>×</Text>
                </Pressable>
              </View>
              <Text style={{ color: '#94a3b8', fontSize: 14, paddingHorizontal: 20, paddingBottom: 16 }}>{description}</Text>
              <ScrollView
                style={{ flex: 1, flexGrow: 1, flexShrink: 1 }}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
                showsVerticalScrollIndicator
                contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(148,163,184,0.2)' }}
              >
                {form}
                {keyboardVisible ? (
                  <View style={[{ paddingTop: 16 }, getExpenseFormActionLayout(true)]}>{actionButton}</View>
                ) : null}
              </ScrollView>
              {!keyboardVisible ? (
                <View style={[{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 }, getExpenseFormActionLayout(false)]}>
                  {actionButton}
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <AppDialog
      visible={visible}
      onOpenChange={handleOpenChange}
      icon={icon}
      title={title}
      description={description}
      primaryLabel={isEditMode ? 'Update' : 'Save'}
      onPrimary={handleSubmit}
      loading={saving}
      revealActionsOnKeyboard
      onClose={handleClose}
    >
      {form}
    </AppDialog>
  );
}
