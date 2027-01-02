import { FeatureIntroButton } from "@/components/features/guides/FeatureIntroButton";
import { FeatureIntroSheet } from "@/components/features/guides/FeatureIntroSheet";
import { FEATURE_INTROS } from "@/constants/featureIntros";
import { useFeatureIntro } from "@/hooks/useFeatureIntro";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { BackButton } from '@/components/BackButton';
import { DEFAULT_STANDARD_HEIGHT, StandardHeader } from '@/components/CediWiseHeader';
import { AddIncomeSheet } from '@/components/features/budget/AddIncomeSheet';
import { IncomePaymentsSection } from '@/components/features/budget/IncomePaymentsSection';
import { useMonthMoneyEditor } from '@/components/features/budget/useMonthMoneyEditor';
import { usePaymentEditor } from '@/components/features/budget/usePaymentEditor';
import { IncomeSourcesView } from '@/components/features/budget/IncomeSourcesView';
import { BudgetModals } from '@/components/features/budget/BudgetModals';
import { useBudgetScreenState } from '@/components/features/budget/useBudgetScreenState';
import { useAppToast } from '@/hooks/useAppToast';
import { useAuth } from '@/hooks/useAuth';
import { useVariableIncome } from '@/hooks/useVariableIncome';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function BudgetIncomeScreen() {
  const budgetIncome = useFeatureIntro("budget-income", useAuth().user?.id);
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { form, derived, budget, modals } = useBudgetScreenState();
  const [showIncomeForm, setShowIncomeForm] = useState(false);
  const { showSuccess, showError } = useAppToast();
  const income = useVariableIncome(user?.id ?? null, budget.state, derived.activeCycle?.id ?? null);
  const payments = usePaymentEditor(income);
  const month = useMonthMoneyEditor(income.current, income.balanceKnown, budget.updateVariableMonth);

  const headerPadding = DEFAULT_STANDARD_HEIGHT + insets.top;

  if (!user?.id) {
    return (
      <View style={{ flex: 1, backgroundColor: 'black' }}>
        <StandardHeader title="Income Sources" leading={<BackButton />} centered actions={[<FeatureIntroButton key="intro" title="Income Sources" onPress={budgetIncome.open} />]} />
        <View className="px-5 py-4" style={{ paddingTop: headerPadding }}>
          <Text className="text-slate-400 mt-8 text-center">Sign in to manage income sources.</Text>
        </View>
      </View>
    );
  }

  if (!derived.cycleIsSet) {
    return (
      <View style={{ flex: 1, backgroundColor: 'black' }}>
        <StandardHeader title="Income Sources" leading={<BackButton />} centered actions={[<FeatureIntroButton key="intro" title="Income Sources" onPress={budgetIncome.open} />]} />
        <View className="px-5 py-4" style={{ paddingTop: headerPadding }}>
          <Text className="text-slate-400 mt-8 text-center">
            Set up your budget cycle first.
          </Text>
        </View>
      </View>
    );
  }

  // Pay that varies is listed as payments. The salary guide and form do not apply.
  if (income.current) {
    return (
      <View style={{ flex: 1, backgroundColor: 'black' }}>
        <StandardHeader title="Income" leading={<BackButton />} centered />
        <ScrollView
          className="px-5"
          contentContainerStyle={{ paddingTop: headerPadding + 12, paddingBottom: 100 }}
          {...headerScrollIndicator}
        >
          <IncomePaymentsSection income={income} current={income.current} onAdd={payments.add} onOpen={payments.open}
            onAskLeft={month.askLeft} onAskBudget={month.askBudget} />
        </ScrollView>
        {payments.sheets}
        {month.sheets}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: 'black' }}>
      <FeatureIntroSheet intro={FEATURE_INTROS["budget-income"]} isOpen={budgetIncome.isOpen} onOpenChange={budgetIncome.onOpenChange} />
      <StandardHeader title="Income Sources" leading={<BackButton />} centered actions={[<FeatureIntroButton key="intro" title="Income Sources" onPress={budgetIncome.open} />]} />
      <ScrollView
        className="px-5"
        contentContainerStyle={{ paddingTop: headerPadding + 12, paddingBottom: 100 }}
        {...headerScrollIndicator}
      >
        <IncomeSourcesView
          sources={budget.state?.incomeSources ?? []}
          onAdd={() => setShowIncomeForm(true)}
          onEdit={(src) => {
            modals.setIncomeToEdit({
              id: src.id,
              name: src.name,
              type: src.type,
              amount: src.amount,
              applyDeductions: src.applyDeductions,
            });
            modals.setShowEditIncomeModal(true);
          }}
          onDelete={(src) => {
            modals.setIncomeToDelete(src);
            modals.setShowDeleteIncomeConfirm(true);
          }}
        />
      </ScrollView>

      <AddIncomeSheet
        isOpen={showIncomeForm}
        onOpenChange={setShowIncomeForm}
        name={form.incomeName}
        setName={form.setIncomeName}
        type={form.incomeType}
        setType={form.setIncomeType}
        amount={form.incomeAmount}
        setAmount={form.setIncomeAmount}
        applyDeductions={form.applyDeductions}
        setApplyDeductions={form.setApplyDeductions}
        onSave={async () => {
            try {
              const amt = parseFloat(form.incomeAmount) || 0;
              const result = await budget.addIncomeSource({
                name: form.incomeName,
                type: form.incomeType,
                amount: amt,
                applyDeductions: form.applyDeductions,
              });
              form.setIncomeAmount('');
              setShowIncomeForm(false);
              if (result?.syncError) {
                showSuccess('Income saved', 'Saved locally; sync failed. It will retry.');
                showError('Sync failed', result.syncError);
              } else {
                showSuccess('Income saved', 'Using local values; syncing in background.');
              }
            } catch (e) {
              showError(
                'Could not save income',
                e instanceof Error ? e.message : 'Please try again.'
              );
            }
          }}
      />

      <BudgetModals
        showAddCustomCategoryModal={false}
        setShowAddCustomCategoryModal={() => { }}
        onAddCategory={async () => { }}
        showTxModal={false}
        setShowTxModal={() => { }}
        cycleCategories={derived.cycleCategories}
        needsOverLimitFor={derived.needsOverLimitFor}
        onAddTransaction={async () => { }}
        onSubmitBatch={async () => ({ count: 0, success: true })}
        onReloadBudget={async () => { }}
        pendingConfirm={null}
        setPendingConfirm={() => { }}
        showNeedsOverModal={false}
        setShowNeedsOverModal={() => { }}
        showResetConfirm={false}
        setShowResetConfirm={() => { }}
        onResetBudget={async () => { }}
        categoryToDelete={null}
        setCategoryToDelete={() => { }}
        showDeleteCategoryConfirm={false}
        setShowDeleteCategoryConfirm={() => { }}
        onDeleteCategory={async () => { }}
        incomeToDelete={modals.incomeToDelete}
        setIncomeToDelete={modals.setIncomeToDelete}
        showDeleteIncomeConfirm={modals.showDeleteIncomeConfirm}
        setShowDeleteIncomeConfirm={modals.setShowDeleteIncomeConfirm}
        onDeleteIncomeSource={async (id) => {
          const result = await budget.deleteIncomeSource(id);
          await budget.reload();
          if (result?.syncError) {
            showError('Sync failed', result.syncError);
          }
        }}
        incomeToEdit={modals.incomeToEdit}
        setIncomeToEdit={modals.setIncomeToEdit}
        showEditIncomeModal={modals.showEditIncomeModal}
        setShowEditIncomeModal={modals.setShowEditIncomeModal}
        onUpdateIncomeSource={async (id, next) => {
          if (!modals.incomeToEdit) return;
          const result = await budget.updateIncomeSource(id, {
            name: next.name ?? modals.incomeToEdit.name,
            type: next.type ?? modals.incomeToEdit.type,
            amount: next.amount ?? modals.incomeToEdit.amount,
            applyDeductions: next.applyDeductions ?? modals.incomeToEdit.applyDeductions,
          });
          await budget.reload();
          if (result?.syncError) {
            showSuccess('Income updated', 'Saved locally; sync failed. It will retry.');
            showError('Sync failed', result.syncError);
          } else {
            showSuccess('Income updated', 'Your income source has been updated.');
          }
        }}
        editingLimit={null}
        setEditingLimit={() => { }}
        showEditLimitModal={false}
        setShowEditLimitModal={() => { }}
        onUpdateCategoryLimit={async () => { }}
        spendingInsights={null}
        allocationExceededResult={null}
        showAllocationExceededModal={false}
        setShowAllocationExceededModal={() => { }}
        onConfirmAllocationExceeded={async () => { }}
        onCloseAllocationExceeded={() => { }}
        showEditCycleModal={false}
        setShowEditCycleModal={() => { }}
        activeCyclePaydayDay={derived.activeCycle?.paydayDay ?? 1}
        onUpdateCycleDay={async () => { }}
      />
    </View>
  );
}
