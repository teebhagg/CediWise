import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BackButton } from '@/components/BackButton';
import { DEFAULT_STANDARD_HEIGHT, StandardHeader } from '@/components/CediWiseHeader';
import { BudgetAutomationList } from '@/components/features/budget/BudgetAutomationList';
import { BudgetNwsAdjustSheet } from '@/components/features/budget/BudgetNwsAdjustSheet';
import { BudgetModals } from '@/components/features/budget/BudgetModals';
import { DeleteAllBudgetDataModal } from '@/components/features/budget/DeleteAllBudgetDataModal';
import { useBudgetScreenState } from '@/components/features/budget/useBudgetScreenState';
import { useTourContext } from '@/contexts/TourContext';
import { useAppToast } from '@/hooks/useAppToast';
import { useAuth } from '@/hooks/useAuth';
import { useAutopilot } from '@/hooks/useAutopilot';
import { clearOnboardingLocalCache } from '@/utils/onboardingState';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { ListGroup, PressableFeedback, Separator } from 'heroui-native';
import { ChevronRight, Sparkles, Trash2 } from 'lucide-react-native';
import { formatCurrency } from '@/utils/formatCurrency';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const AUTH_STORAGE_KEYS = [
  "sb-access-token",
  "sb-refresh-token",
  "supabase.auth.token",
] as const;

function authStorageKeyMatches(key: string): boolean {
  return AUTH_STORAGE_KEYS.some((prefix) => key.includes(prefix));
}

const AUTOPILOT_LABEL = {
  on: 'On. Bills and leftover money are handled for you',
  partly: 'Partly on',
  off: 'Off',
} as const;

const SECTION_LABEL_CLASS = 'text-slate-400 text-xs uppercase tracking-wider mb-2.5 ml-1';

function SettingRow({ title, value, onPress }: { title: string; value?: string; onPress: () => void }) {
  return (
    <PressableFeedback
      animation={false}
      accessibilityRole="button"
      accessibilityLabel={value ? `${title}, ${value}` : title}
      onPress={() => {
        void Haptics.selectionAsync().catch(() => {});
        onPress();
      }}>
      <PressableFeedback.Scale />
      <PressableFeedback.Ripple />
      <ListGroup.Item disabled>
        <ListGroup.ItemContent>
          <ListGroup.ItemTitle>{title}</ListGroup.ItemTitle>
          {value ? <ListGroup.ItemDescription className="text-slate-400">{value}</ListGroup.ItemDescription> : null}
        </ListGroup.ItemContent>
        <ListGroup.ItemSuffix>
          <ChevronRight size={18} color="#94A3B8" />
        </ListGroup.ItemSuffix>
      </ListGroup.Item>
    </PressableFeedback>
  );
}

export default function BudgetSettingsScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { user } = useAuth();
  const { resetTourSeen } = useTourContext();
  const { showSuccess, showError } = useAppToast();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { derived, budget, modals } = useBudgetScreenState();
  const autopilot = useAutopilot();
  const [showDeleteAllBudgetModal, setShowDeleteAllBudgetModal] = useState(false);
  const headerPadding = DEFAULT_STANDARD_HEIGHT + insets.top;

  const handleClearAllLocalStorage = async () => {
    if (!user?.id) return;
    try {
      await Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Warning,
      ).catch(() => {});
      const allKeys = await AsyncStorage.getAllKeys();
      const keysToRemove = allKeys.filter((key) => !authStorageKeyMatches(key));
      if (keysToRemove.length > 0) {
        await AsyncStorage.multiRemove(keysToRemove);
      }
      await clearOnboardingLocalCache(user.id);
      router.dismissTo("/(tabs)/(home)");
      showSuccess(
        "Cleared",
        "App caches were cleared on this device while preserving auth state. Dev testing state is now clean.",
      );
    } catch {
      showError("Error", "Could not clear local storage");
    }
  };

  if (!user?.id) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000000' }}>
        <StandardHeader title="Budget Settings" leading={<BackButton morphId="budget-settings" />} centered />
        <View className="px-5 py-4" style={{ paddingTop: headerPadding }}>
          <Text className="text-slate-400 mt-8 text-center">Sign in to manage budget settings.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <StandardHeader title="Budget Settings" leading={<BackButton morphId="budget-settings" />} centered />
      <ScrollView
        className="px-5"
        contentContainerStyle={{ paddingTop: headerPadding, paddingBottom: 100 }}
        {...headerScrollIndicator}
      >
        <View className="gap-6 pt-4">
          <View>
            <Text className={SECTION_LABEL_CLASS}>Your cycle</Text>
            <ListGroup variant="tertiary" className="rounded-xl overflow-hidden bg-[rgba(18,22,33,0.9)]">
              {derived.cycleIsSet && derived.activeCycle ? (
                <>
                  <SettingRow
                    title={derived.activeCycle.incomeMode === "variable" ? "Budget month starts" : "Payday"}
                    value={`Day ${derived.activeCycle.paydayDay} of each month`}
                    onPress={() => modals.setShowEditCycleModal(true)}
                  />
                  <Separator className="mx-4" />
                  <SettingRow
                    title="Needs / Wants / Savings"
                    value={[derived.activeCycle.needsPct, derived.activeCycle.wantsPct, derived.activeCycle.savingsPct]
                      .map((pct) => Math.round(pct * 100))
                      .join(' / ')}
                    onPress={() => modals.setShowNwsAdjustSheet(true)}
                  />
                  <Separator className="mx-4" />
                </>
              ) : null}
              <SettingRow
                title="Income and fixed costs"
                value={derived.vitalsSummary
                  ? `₵${formatCurrency(derived.vitalsSummary.netIncome)} take-home, ₵${formatCurrency(derived.vitalsSummary.fixedCosts)} fixed`
                  : 'Set up in about 2 minutes'}
                onPress={() => router.push('/vitals?mode=edit')}
              />
            </ListGroup>
          </View>

          <View>
            <Text className={SECTION_LABEL_CLASS}>Automation</Text>
            <ListGroup variant="tertiary" className="mb-3 rounded-xl overflow-hidden bg-[rgba(18,22,33,0.9)]">
              <SettingRow title="Autopilot" value={AUTOPILOT_LABEL[autopilot.state]} onPress={() => router.push('/budget/autopilot')} />
            </ListGroup>
            <BudgetAutomationList />
          </View>

          <View>
            <Text className={SECTION_LABEL_CLASS}>Data</Text>
          <Pressable
            onPress={() => setShowDeleteAllBudgetModal(true)}
            className="flex-row items-center justify-between py-4 px-4 rounded-md bg-orange-500/10 border border-orange-500/20 active:bg-orange-500/20"
          >
            <View className="flex-row items-center gap-2">
              <Trash2 size={18} color="#F97316" />
              <Text className="text-orange-400 font-semibold">
                Delete all budget data
              </Text>
            </View>
          </Pressable>
          </View>

          {__DEV__ ? (
            <>
              <Pressable
                onPress={async () => {
                  try {
                    await Haptics.notificationAsync(
                      Haptics.NotificationFeedbackType.Success,
                    ).catch(() => { });
                    await resetTourSeen();
                    router.dismissTo("/(tabs)/(home)");
                    showSuccess(
                      "Reset",
                      "Onboarding state cleared locally and in your account. Home will reopen for fresh testing.",
                    );
                  } catch {
                    showError("Error", "Could not reset tour");
                  }
                }}
                className="flex-row items-center justify-between py-4 px-4 rounded-xl bg-amber-500/10 border border-amber-500/30 active:bg-amber-500/20"
              >
                <View className="flex-row items-center gap-2">
                  <Sparkles size={18} color="#F59E0B" />
                  <Text className="text-amber-400 font-semibold">Reset tour seen</Text>
                </View>
                <Text className="text-slate-400 text-sm">
                  Dev only
                </Text>
              </Pressable>
              <Pressable
                onPress={handleClearAllLocalStorage}
                className="flex-row items-center justify-between py-4 px-4 rounded-xl bg-orange-500/10 border border-orange-500/30 active:bg-orange-500/20"
              >
                <View className="flex-row items-center gap-2">
                  <Trash2 size={18} color="#F97316" />
                  <Text className="text-orange-400 font-semibold">Clear all local storage</Text>
                </View>
                <Text className="text-slate-400 text-sm">
                  Dev only
                </Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </ScrollView>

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
        setShowResetConfirm={() => {}}
        onResetBudget={async () => {}}
        categoryToDelete={null}
        setCategoryToDelete={() => { }}
        showDeleteCategoryConfirm={false}
        setShowDeleteCategoryConfirm={() => { }}
        onDeleteCategory={async () => { }}
        incomeToDelete={null}
        setIncomeToDelete={() => { }}
        showDeleteIncomeConfirm={false}
        setShowDeleteIncomeConfirm={() => { }}
        onDeleteIncomeSource={async () => { }}
        incomeToEdit={null}
        setIncomeToEdit={() => { }}
        showEditIncomeModal={false}
        setShowEditIncomeModal={() => { }}
        onUpdateIncomeSource={async () => { }}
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
        showEditCycleModal={modals.showEditCycleModal}
        setShowEditCycleModal={modals.setShowEditCycleModal}
        activeCyclePaydayDay={derived.activeCycle?.paydayDay ?? 1}
        incomeVaries={derived.activeCycle?.incomeMode === "variable"}
        onUpdateCycleDay={async (nextDay) => {
          await budget.updateCycleDay(nextDay);
          await budget.reload();
        }}
      />

      <BudgetNwsAdjustSheet
        visible={modals.showNwsAdjustSheet}
        preview={derived.nwsAdjustPreview}
        onClose={() => modals.setShowNwsAdjustSheet(false)}
        onApply={modals.handleApplyNwsAdjust}
      />

      <DeleteAllBudgetDataModal
        visible={showDeleteAllBudgetModal}
        onClose={() => setShowDeleteAllBudgetModal(false)}
        onConfirm={async (removeProfile) => {
          try {
            await budget.deleteAllBudgetData(removeProfile);
          } catch (e) {
            setShowDeleteAllBudgetModal(false);
            showError(
              'Error',
              e instanceof Error ? e.message : 'Failed to delete budget data'
            );
            throw e;
          }
        }}
        onComplete={() => {
          setShowDeleteAllBudgetModal(false);
          setTimeout(() => router.dismissTo('/(tabs)/(budget)'), 100);
        }}
      />
    </View>
  );
}
