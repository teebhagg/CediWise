import type { BudgetBucket, BudgetCategory, IncomeSource } from '../../../types/budget';
import type { AllocationExceededResult } from '../../../utils/allocationExceeded';
import type { SpendingInsight } from '../../../utils/spendingPatterns';
import { computeSuggestedLimit } from '../../../utils/spendingPatternsLogic';
import { reportError } from '@/utils/telemetry';
import { AllocationExceededModal } from '../../AllocationExceededModal';
import { BatchTransactionModal } from '../../BatchTransactionModal';
import { ConfirmModal } from '../../ConfirmModal';
import { EditCategoryLimitModal } from '../../EditCategoryLimitModal';
import { EditCycleDayModal } from '../../EditCycleDayModal';
import { EditIncomeSourceModal } from '../../EditIncomeSourceModal';
import { AddCustomCategoryBottomSheet } from './AddCustomCategoryBottomSheet';

interface PendingConfirm {
  bucket: BudgetBucket;
  categoryId?: string | null;
  amount: number;
  note?: string;
}

/** Editable fields for income source (subset of IncomeSource) */
type IncomeToEdit = Pick<IncomeSource, 'id' | 'name' | 'type' | 'amount' | 'applyDeductions'>;

interface EditingLimit {
  id: string;
  name: string;
  bucket: BudgetBucket;
  current: number;
  /** Phase 3.2: Pre-filled from advisor limit_adjustment */
  suggestedLimit?: number;
}

interface BudgetModalsProps {
  showAddCustomCategoryModal: boolean;
  setShowAddCustomCategoryModal: (v: boolean) => void;
  onAddCategory: (params: {
    name: string;
    bucket: BudgetBucket;
    limitAmount: number;
    icon?: import('@/constants/categoryIcons').CategoryIconName;
  }) => Promise<void>;

  showTxModal: boolean;
  setShowTxModal: (v: boolean) => void;
  cycleCategories: BudgetCategory[];
  needsOverLimitFor: (categoryId: string | null | undefined, amount: number) => boolean;
  onAddTransaction: (params: {
    amount: number;
    note?: string;
    bucket: BudgetBucket;
    categoryId?: string | null;
  }) => Promise<void>;
  onSubmitBatch: () => Promise<{ count: number; success: boolean }>;
  onReloadBudget: () => Promise<void>;
  pendingConfirm: PendingConfirm | null;
  setPendingConfirm: (v: PendingConfirm | null) => void;
  showNeedsOverModal: boolean;
  setShowNeedsOverModal: (v: boolean) => void;

  showResetConfirm: boolean;
  setShowResetConfirm: (v: boolean) => void;
  onResetBudget: () => Promise<void>;

  categoryToDelete: { id: string; name: string } | null;
  setCategoryToDelete: (v: { id: string; name: string } | null) => void;
  showDeleteCategoryConfirm: boolean;
  setShowDeleteCategoryConfirm: (v: boolean) => void;
  onDeleteCategory: (id: string) => Promise<void>;

  incomeToDelete: { id: string; name: string } | null;
  setIncomeToDelete: (v: { id: string; name: string } | null) => void;
  showDeleteIncomeConfirm: boolean;
  setShowDeleteIncomeConfirm: (v: boolean) => void;
  onDeleteIncomeSource: (id: string) => Promise<void>;

  incomeToEdit: IncomeToEdit | null;
  setIncomeToEdit: (v: IncomeToEdit | null) => void;
  showEditIncomeModal: boolean;
  setShowEditIncomeModal: (v: boolean) => void;
  onUpdateIncomeSource: (id: string, next: Partial<IncomeToEdit>) => Promise<void>;

  editingLimit: EditingLimit | null;
  setEditingLimit: (v: EditingLimit | null) => void;
  showEditLimitModal: boolean;
  setShowEditLimitModal: (v: boolean) => void;
  onUpdateCategoryLimit: (id: string, nextLimit: number) => Promise<void>;
  spendingInsights?: SpendingInsight[] | null;

  allocationExceededResult: AllocationExceededResult | null;
  showAllocationExceededModal: boolean;
  setShowAllocationExceededModal: (v: boolean) => void;
  onConfirmAllocationExceeded: () => Promise<void>;
  onCloseAllocationExceeded: () => void;
  showFlexibleOverNetAck?: boolean;
  onTrimCategories?: () => void;
  onAdjustSplit?: () => void;

  showEditCycleModal: boolean;
  setShowEditCycleModal: (v: boolean) => void;
  activeCyclePaydayDay: number;
  incomeVaries?: boolean;
  onUpdateCycleDay: (nextDay: number) => Promise<void>;
}

export function BudgetModals({
  showAddCustomCategoryModal,
  setShowAddCustomCategoryModal,
  onAddCategory,
  showTxModal,
  setShowTxModal,
  cycleCategories,
  needsOverLimitFor,
  onAddTransaction,
  onSubmitBatch,
  onReloadBudget,
  pendingConfirm,
  setPendingConfirm,
  showNeedsOverModal,
  setShowNeedsOverModal,
  showResetConfirm,
  setShowResetConfirm,
  onResetBudget,
  categoryToDelete,
  setCategoryToDelete,
  showDeleteCategoryConfirm,
  setShowDeleteCategoryConfirm,
  onDeleteCategory,
  incomeToDelete,
  setIncomeToDelete,
  showDeleteIncomeConfirm,
  setShowDeleteIncomeConfirm,
  onDeleteIncomeSource,
  incomeToEdit,
  setIncomeToEdit,
  showEditIncomeModal,
  setShowEditIncomeModal,
  onUpdateIncomeSource,
  editingLimit,
  setEditingLimit,
  showEditLimitModal,
  setShowEditLimitModal,
  onUpdateCategoryLimit,
  spendingInsights,
  allocationExceededResult,
  showAllocationExceededModal,
  setShowAllocationExceededModal,
  onConfirmAllocationExceeded,
  onCloseAllocationExceeded,
  showFlexibleOverNetAck,
  onTrimCategories,
  onAdjustSplit,
  showEditCycleModal,
  setShowEditCycleModal,
  activeCyclePaydayDay,
  incomeVaries,
  onUpdateCycleDay,
}: BudgetModalsProps) {
  return (
    <>
      <AddCustomCategoryBottomSheet
        visible={showAddCustomCategoryModal}
        onClose={() => setShowAddCustomCategoryModal(false)}
        onAdd={async (params) => {
          await onAddCategory(params);
          setShowAddCustomCategoryModal(false);
        }}
      />

      <BatchTransactionModal
        visible={showTxModal}
        categories={cycleCategories}
        onClose={() => setShowTxModal(false)}
        onSubmitAll={async () => {
          let result: { count: number; success: boolean } | undefined;
          try {
            result = await onSubmitBatch();
            if (result.success && result.count > 0) {
              await onReloadBudget();
            }
            if (result.success) {
              setShowTxModal(false);
            }
          } catch (error) {
            reportError(error, {
              feature: 'budget',
              operation: 'submit_batch',
              extra: { result },
            });
          }
        }}
      />

      <ConfirmModal
        visible={showNeedsOverModal}
        title="Needs limit exceeded"
        description="This expense will push a Needs category above its limit. Log anyway?"
        confirmLabel="Log anyway"
        onClose={() => {
          setShowNeedsOverModal(false);
          setPendingConfirm(null);
        }}
        onConfirm={async () => {
          setShowNeedsOverModal(false);
          if (!pendingConfirm) return;
          await onAddTransaction(pendingConfirm);
          setPendingConfirm(null);
        }}
      />

      <ConfirmModal
        visible={showResetConfirm}
        title="Reset budget?"
        description="This clears your local Budget data and deletes your Budget data from Supabase. This action cannot be undone."
        confirmLabel="Reset"
        onClose={() => setShowResetConfirm(false)}
        onConfirm={async () => {
          setShowResetConfirm(false);
          await onResetBudget();
        }}
      />

      <ConfirmModal
        visible={showDeleteCategoryConfirm}
        title="Delete category?"
        description={
          categoryToDelete
            ? `Delete "${categoryToDelete.name}"? This removes it locally and deletes it from Supabase.`
            : 'Delete this category?'
        }
        confirmLabel="Delete"
        onClose={() => {
          setShowDeleteCategoryConfirm(false);
          setCategoryToDelete(null);
        }}
        onConfirm={async () => {
          setShowDeleteCategoryConfirm(false);
          if (!categoryToDelete) return;
          await onDeleteCategory(categoryToDelete.id);
          setCategoryToDelete(null);
        }}
      />

      <ConfirmModal
        visible={showDeleteIncomeConfirm}
        title="Remove income source?"
        description={
          incomeToDelete
            ? `Remove "${incomeToDelete.name}"? This updates your category limits and deletes it from Supabase.`
            : 'Remove this income source?'
        }
        confirmLabel="Remove"
        onClose={() => {
          setShowDeleteIncomeConfirm(false);
          setIncomeToDelete(null);
        }}
        onConfirm={async () => {
          setShowDeleteIncomeConfirm(false);
          if (!incomeToDelete) return;
          await onDeleteIncomeSource(incomeToDelete.id);
          setIncomeToDelete(null);
        }}
      />

      <EditIncomeSourceModal
        visible={showEditIncomeModal}
        initial={{
          name: incomeToEdit?.name ?? 'Income',
          type: incomeToEdit?.type ?? 'primary',
          amount: incomeToEdit?.amount ?? 0,
          applyDeductions: incomeToEdit?.applyDeductions ?? false,
        }}
        onClose={() => {
          setShowEditIncomeModal(false);
          setIncomeToEdit(null);
        }}
        onSave={async (next) => {
          if (!incomeToEdit) return;
          await onUpdateIncomeSource(incomeToEdit.id, next);
          setShowEditIncomeModal(false);
          setIncomeToEdit(null);
        }}
      />

      <EditCategoryLimitModal
        visible={showEditLimitModal}
        categoryName={editingLimit?.name ?? 'Category'}
        currentLimit={editingLimit?.current ?? 0}
        suggestedLimit={
          editingLimit?.suggestedLimit ??
          (editingLimit && spendingInsights?.length
            ? (() => {
              const insight = spendingInsights.find((i) => i.categoryId === editingLimit.id);
              if (!insight || insight.avgSpent <= 0) return null;
              return computeSuggestedLimit(
                insight.avgSpent,
                insight.variance ?? 0,
                insight.trend,
                editingLimit.current
              );
            })()
            : null)
        }
        onClose={() => {
          setShowEditLimitModal(false);
          setEditingLimit(null);
        }}
        onSave={async (nextLimit) => {
          if (!editingLimit) return;
          await onUpdateCategoryLimit(editingLimit.id, nextLimit);
          setShowEditLimitModal(false);
          setEditingLimit(null);
        }}
      />

      <AllocationExceededModal
        visible={showAllocationExceededModal}
        result={allocationExceededResult}
        onClose={onCloseAllocationExceeded}
        onConfirm={onConfirmAllocationExceeded}
        showFlexibleAck={showFlexibleOverNetAck}
        onTrimCategories={onTrimCategories}
        onAdjustSplit={onAdjustSplit}
      />

      <EditCycleDayModal
        visible={showEditCycleModal}
        currentDay={activeCyclePaydayDay}
        incomeVaries={incomeVaries}
        onClose={() => setShowEditCycleModal(false)}
        onSave={async (nextDay) => {
          await onUpdateCycleDay(nextDay);
          setShowEditCycleModal(false);
        }}
      />
    </>
  );
}
