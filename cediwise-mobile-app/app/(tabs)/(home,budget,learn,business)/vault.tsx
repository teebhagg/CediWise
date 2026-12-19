import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { RefreshStatus } from "@/components/common/RefreshStatus";
import { FeatureIntroButton } from "@/components/features/guides/FeatureIntroButton";
import { PullRefreshControl, PullRefreshRow, usePullRefreshScroll } from "@/components/common/PullRefresh";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { FlashList } from "@shopify/flash-list";
import { Stack } from "expo-router";
import * as Haptics from "expo-haptics";
import { Landmark, Plus } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { FeatureIntroSheet } from "@/components/features/guides/FeatureIntroSheet";
import { FEATURE_INTROS } from "@/constants/featureIntros";
import { useFeatureIntro } from "@/hooks/useFeatureIntro";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppDialog } from "@/components/AppDialog";
import { Card } from "@/components/Card";
import { FeatureErrorBoundary } from "@/components/FeatureErrorBoundary";
import {
  filterAndSortVaultDeposits,
  VaultDepositListItem,
  type VaultDepositFilter,
} from "@/components/features/vault/VaultDepositHistory";
import {
  InitialBalanceInput,
  type InitialBalanceInputRef,
} from "@/components/features/vault/InitialBalanceInput";
import { VaultSparkline } from "@/components/features/vault/VaultSparkline";
import { useAuth } from "@/hooks/useAuth";
import { useVaultStore } from "@/stores/vaultStore";
import { waitWhile } from "@/utils/waitWhile";
import type { VaultDeposit } from "@/types/budget";
import { computeVaultTotal } from "@/utils/vaultCalculator";
import { formatCurrency } from "@/utils/formatCurrency";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { getVaultSyncStatus } from "@/utils/vaultSyncStatus";

const FILTERS: { key: VaultDepositFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "cycle_rollover", label: "Surpluses" },
  { key: "initial", label: "Initial" },
];

const headerActionStyles = StyleSheet.create({
  actionTrigger: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});

function VaultScreenInner() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { pullY, scrollY: pullScrollY, onScroll: onPullScroll } = usePullRefreshScroll();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const vaultIntro = useFeatureIntro("savings-vault", user?.id);
  const deposits = useVaultStore((s) => s.deposits);
  const summary = useVaultStore((s) => s.summary);
  const isLoading = useVaultStore((s) => s.isLoading);
  const lastSyncedAt = useVaultStore((s) => s.lastSyncedAt);
  const lastError = useVaultStore((s) => s.lastError);
  const refreshFromRemote = useVaultStore((s) => s.refreshFromRemote);
  const setInitialBalance = useVaultStore((s) => s.setInitialBalance);
  const startingBalanceRef = useRef<InitialBalanceInputRef>(null);

  const [filter, setFilter] = useState<VaultDepositFilter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [startingBalanceOpen, setStartingBalanceOpen] = useState(false);
  const [startingBalanceSubmitting, setStartingBalanceSubmitting] = useState(false);

  const sparkPoints = useMemo(
    () => summary?.sparklinePoints ?? computeVaultTotal(deposits).sparklinePoints,
    [summary, deposits],
  );

  const listData = useMemo(
    () => filterAndSortVaultDeposits(deposits, filter),
    [deposits, filter],
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const start = Date.now();
    try {
      await refreshFromRemote();
    } finally {
      await waitWhile(() => useVaultStore.getState().isLoading, {
        timeoutMs: 6_000,
        intervalMs: 48,
      });
      const elapsed = Date.now() - start;
      if (elapsed < 300) {
        await new Promise<void>((r) => setTimeout(r, 300 - elapsed));
      }
      setRefreshing(false);
    }
  }, [refreshFromRemote]);

  const total = summary?.totalBalance ?? 0;
  const initialBal = summary?.initialBalance ?? 0;
  const syncStatus = getVaultSyncStatus({
    isLoading,
    isRefreshing: refreshing,
    lastError,
    lastSyncedAt,
  });

  const closeStartingBalanceDialog = useCallback(() => {
    setStartingBalanceOpen(false);
  }, []);

  const handleStartingBalanceOpenChange = useCallback((open: boolean) => {
    if (!open) setStartingBalanceOpen(false);
  }, []);

  const openStartingBalanceDialog = useCallback(() => {
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      /* ignore */
    }
    setStartingBalanceOpen(true);
  }, []);

  const saveStartingBalance = useCallback(
    async (amount: number) => {
      await setInitialBalance(amount);
    },
    [setInitialBalance],
  );

  const onStartingBalancePrimary = useCallback(async () => {
    setStartingBalanceSubmitting(true);
    try {
      await startingBalanceRef.current?.submit();
    } finally {
      setStartingBalanceSubmitting(false);
    }
  }, []);

  const listHeader = useMemo(
    () => (
      <View className="pb-4">
        <Card className="border-emerald-500/20">
          <Text className="text-white/60 text-xs uppercase tracking-wider mb-1">
            Tracked savings deposits
          </Text>
          <Text className="text-white text-4xl font-bold">₵{formatCurrency(total)}</Text>
          <Text className="text-white/55 text-xs mt-1">
            This CediWise record may differ from your bank or MoMo balance.
          </Text>
          <Text
            className={lastError ? "text-amber-300 text-xs mt-2" : "text-white/45 text-xs mt-2"}
            accessibilityRole="text">
            {syncStatus}
          </Text>
          <View className="items-center mt-4">
            <VaultSparkline points={sparkPoints} width={320} height={120} />
          </View>
        </Card>

        <Text className="text-white font-semibold mb-2 mt-4">History</Text>
        <View className="flex-row flex-wrap gap-2 mb-3">
          {FILTERS.map((f) => (
            <Pressable
              key={f.key}
              onPress={() => setFilter(f.key)}
              className={`px-3 py-2 rounded-full border ${filter === f.key
                ? "bg-emerald-500/25 border-emerald-500/50"
                : "bg-white/5 border-white/10"
                }`}>
              <Text
                className={
                  filter === f.key ? "text-emerald-200 text-sm" : "text-white/70 text-sm"
                }>
                {f.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    ),
    [filter, lastError, sparkPoints, syncStatus, total],
  );

  const listEmpty = useCallback(
    () => (
      <View className="py-8 px-2">
        <Text className="text-white/50 text-center text-sm">
          No deposits to show for this filter.
        </Text>
      </View>
    ),
    [],
  );

  const renderItem = useCallback(
    ({ item }: { item: VaultDeposit }) => <VaultDepositListItem item={item} />,
    [],
  );

  const itemSeparator = useCallback(() => <View style={{ height: 10 }} />, []);

  return (
    <View className="flex-1 bg-black">
      <FeatureIntroSheet intro={FEATURE_INTROS["savings-vault"]} isOpen={vaultIntro.isOpen} onOpenChange={vaultIntro.onOpenChange} />
      {usesIOS26NativeHeader() ? <Stack.Screen options={{
        title: "Savings Vault",
        headerLargeTitle: false,
        headerBackButtonDisplayMode: "minimal",
        headerRight: () => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>{[
<FeatureIntroButton key="intro" title="Savings Vault" onPress={vaultIntro.open} />,
          <Pressable
            key="vault-starting-balance"
            onPress={openStartingBalanceDialog}
            style={headerActionStyles.actionTrigger}
            className="rounded-full bg-emerald-500"
            accessibilityLabel="Set or edit starting balance"
            accessibilityRole="button">
            <Plus size={22} color="#000000" />
          </Pressable>
          ]}</View>
        ),
      }} /> : <StandardHeader
        title="Savings Vault"
        leading={<BackButton />}
        centered
        actions={[
        <FeatureIntroButton key="intro" title="Savings Vault" onPress={vaultIntro.open} />,
          <Pressable
            key="vault-starting-balance"
            onPress={openStartingBalanceDialog}
            style={headerActionStyles.actionTrigger}
            className="rounded-full bg-emerald-500"
            accessibilityLabel="Set or edit starting balance"
            accessibilityRole="button">
            <Plus size={22} color="#000000" />
          </Pressable>,
        ]}
      />}
      <RefreshStatus refreshing={refreshing} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}>
        <FlashList
          style={{ flex: 1 }}
          data={listData}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={<>
            <PullRefreshRow pullY={pullY} refreshing={refreshing} />
            {listHeader}
          </>}
          ListEmptyComponent={listEmpty}
          ItemSeparatorComponent={itemSeparator}
          renderItem={renderItem}
          onScroll={onPullScroll}
          scrollEventThrottle={16}
          refreshControl={
            <PullRefreshControl
              pullY={pullY} scrollY={pullScrollY}
              refreshing={refreshing}
              onRefresh={onRefresh}
            />
          }
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: getStandardHeaderBodyOffsetTop(insets.top),
            paddingBottom: insets.bottom + 32,
          }}
          showsVerticalScrollIndicator={false} {...headerScrollIndicator}
        />
      </KeyboardAvoidingView>

      <AppDialog
        visible={startingBalanceOpen}
        onOpenChange={handleStartingBalanceOpenChange}
        icon={
          <View className="w-10 h-10 rounded-full bg-emerald-500/20 items-center justify-center border border-emerald-500/35">
            <Landmark size={22} color="rgba(52, 211, 153, 0.95)" />
          </View>
        }
        title="Starting balance"
        description="How much have you already saved? (Bank, Momo, Susu, cash — your best estimate.) This is only used inside CediWise; it does not connect to your accounts. You can update this anytime."
        primaryLabel="Save starting balance"
        onPrimary={onStartingBalancePrimary}
        primaryDisabled={isLoading}
        secondaryLabel="Cancel"
        onSecondary={closeStartingBalanceDialog}
        loading={startingBalanceSubmitting}
        onClose={closeStartingBalanceDialog}>
        <InitialBalanceInput
          ref={startingBalanceRef}
          variant="appDialog"
          submitLocked={startingBalanceSubmitting}
          initialValue={initialBal}
          onSave={saveStartingBalance}
          onSaved={closeStartingBalanceDialog}
          disabled={!user?.id || isLoading}
        />
      </AppDialog>
    </View>
  );
}

export default function VaultScreen() {
  return (
    <FeatureErrorBoundary
      feature="vault"
      title="Savings Vault unavailable"
      description="We could not show your vault. Try again or go back and reopen Savings Vault."
    >
      <VaultScreenInner />
    </FeatureErrorBoundary>
  );
}
