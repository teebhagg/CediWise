import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { RefreshStatus } from "@/components/common/RefreshStatus";
import { FeatureIntroButton } from "@/components/features/guides/FeatureIntroButton";
import { FeatureIntroSheet } from "@/components/features/guides/FeatureIntroSheet";
import { FEATURE_INTROS } from "@/constants/featureIntros";
import { useFeatureIntro } from "@/hooks/useFeatureIntro";
import { PullRefreshControl, PullRefreshRow, usePullRefreshScroll } from "@/components/common/PullRefresh";
import { DEFAULT_BOTTOM_HEIGHT } from "@/components/CediWiseHeader";
import { HeaderFilterChip } from "@/components/header/HeaderFilterChip";
import { Button } from '@/components/PlatformButton';
import { FlashList } from "@shopify/flash-list";
import * as Haptics from "expo-haptics";
import { Stack, router } from "expo-router";
import { Dialog } from "heroui-native";
import { CheckCircle2, ChevronRight, Info, LayoutTemplate } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Platform, StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Card } from "@/components/Card";
import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import { useBudget } from "@/hooks/useBudget";
import type { BudgetTemplate, LifeStage } from "@/types/budget";
import { analytics } from "@/utils/analytics";
import { emitBudgetChangedNow } from "@/utils/budgetStorage";
import { log } from "@/utils/logger";
import { reportError } from "@/utils/telemetry";
import { formatAllocation } from "@/utils/reallocationEngine";
import { supabase } from "@/utils/supabase";
import { getStandardHeaderBodyOffsetTop, getStandardHeaderWithBottomBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";

const LIFE_STAGE_FILTERS: { value: LifeStage | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "student", label: "Student" },
  { value: "young_professional", label: "Young Professional" },
  { value: "family", label: "Family" },
  { value: "retiree", label: "Retiree" },
];

export default function BudgetTemplatesScreen() {
  const budgetTemplates = useFeatureIntro("budget-templates", useAuth().user?.id);
  const headerScrollIndicator = useHeaderScrollIndicator(DEFAULT_BOTTOM_HEIGHT);
  const { pullY, scrollY: pullScrollY, onScroll: onPullScroll } = usePullRefreshScroll();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const budget = useBudget(user?.id);
  const { showSuccess, showError, showInfo } = useAppToast();
  const activeCycleId = budget.activeCycle?.id;
  const [templates, setTemplates] = useState<BudgetTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedLifeStage, setSelectedLifeStage] = useState<LifeStage | "all">("all");
  const [applyModalVisible, setApplyModalVisible] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<BudgetTemplate | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [shouldNavigateBackAfterApply, setShouldNavigateBackAfterApply] = useState(false);

  const loadTemplates = useCallback(async () => {
    if (!supabase) {
      showError('Error', 'Failed to load budget templates');
      return;
    };
    try {
      const { data, error } = await supabase
        .from("budget_templates")
        .select("*")
        .order("sort_order", { ascending: true });

      if (error) throw error;

      const loadedTemplates: BudgetTemplate[] = (data || []).map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
        targetAudience: row.target_audience,
        lifeStage: row.life_stage as LifeStage | null,
        needsPct: Number(row.needs_pct),
        wantsPct: Number(row.wants_pct),
        savingsPct: Number(row.savings_pct),
        recommendedCategories: row.recommended_categories,
        isDefault: row.is_default,
        sortOrder: row.sort_order,
        createdAt: row.created_at,
      }));

      setTemplates(loadedTemplates);
    } catch (error) {
      log.error("Failed to load templates:", error);
      reportError(error, {
        feature: "budget",
        operation: "load_budget_templates",
        screen: "/budget-templates",
      });
      showError("Error", "Failed to load budget templates");
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const start = Date.now();
    try {
      await loadTemplates();
    } finally {
      const elapsed = Date.now() - start;
      if (elapsed < 500) {
        await new Promise<void>((r) => setTimeout(r, 500 - elapsed));
      }
      setRefreshing(false);
    }
  }, [loadTemplates]);

  const openApplyModal = useCallback((template: BudgetTemplate) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (!activeCycleId) {
      showError("No active budget", "Create a budget first, then apply a template.");
      return;
    }
    setSelectedTemplate(template);
    setApplyModalVisible(true);
  }, [activeCycleId, showError]);

  const closeApplyModal = useCallback(() => {
    if (!isApplying) {
      setApplyModalVisible(false);
      setSelectedTemplate(null);
    }
  }, [isApplying]);

  const handleConfirmApply = useCallback(async () => {
    if (!selectedTemplate || !activeCycleId || !user?.id) return;
    setIsApplying(true);
    try {
      await budget.applyTemplate(activeCycleId, {
        needsPct: selectedTemplate.needsPct,
        wantsPct: selectedTemplate.wantsPct,
        savingsPct: selectedTemplate.savingsPct,
      });
      await budget.syncNow();
      await budget.reload();
      emitBudgetChangedNow(user.id);
      analytics.budgetTemplateApplied({ templateId: selectedTemplate.id, templateName: selectedTemplate.name });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setApplyModalVisible(false);
      setSelectedTemplate(null);
      setShouldNavigateBackAfterApply(true);
      showSuccess("Success", "Template applied successfully!");
    } catch (e) {
      log.error("Failed to apply template:", e);
      showError("Error", "Could not apply template. Please try again.");
    } finally {
      setIsApplying(false);
    }
  }, [activeCycleId, budget, selectedTemplate, user?.id, showError, showSuccess]);

  useEffect(() => {
    if (!applyModalVisible && shouldNavigateBackAfterApply) {
      setShouldNavigateBackAfterApply(false);
      router.back();
    }
  }, [applyModalVisible, shouldNavigateBackAfterApply]);

  const handlePreview = useCallback((template: BudgetTemplate) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // TODO: Show detailed preview modal
    showInfo("Preview", "Preview modal coming soon");
  }, [showInfo]);

  const renderTemplateRow = useCallback(
    ({ item }: { item: BudgetTemplate }) => (
      <TemplateCard
        template={item}
        onApply={openApplyModal}
        onPreview={handlePreview}
        delay={0}
      />
    ),
    [openApplyModal, handlePreview],
  );

  const LifeStageChip = Platform.OS === "ios" ? HeaderFilterChip : FilterChip;
  const renderLifeStageFilter = useCallback(
    ({ item }: { item: (typeof LIFE_STAGE_FILTERS)[number] }) => (
      <LifeStageChip
        label={item.label}
        selected={selectedLifeStage === item.value}
        onPress={() => setSelectedLifeStage(item.value)}
      />
    ),
    [LifeStageChip, selectedLifeStage],
  );

  const lifeStageKeyExtractor = useCallback(
    (item: (typeof LIFE_STAGE_FILTERS)[number]) => item.value,
    [],
  );

  // Filter templates
  const filteredTemplates = templates.filter(
    (t) => selectedLifeStage === "all" || t.lifeStage === selectedLifeStage
  );

  const allocationPreview = selectedTemplate
    ? formatAllocation(selectedTemplate.needsPct, selectedTemplate.wantsPct, selectedTemplate.savingsPct)
    : "";

  const lifeStageBottom = (
    <FlatList
      horizontal
      data={LIFE_STAGE_FILTERS}
      keyExtractor={lifeStageKeyExtractor}
      renderItem={renderLifeStageFilter}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{
        flexDirection: "row",
        gap: 10,
        alignItems: "center",
        paddingHorizontal: 20,
      }}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: 'black' }} className="flex-1 bg-[#0A0A0A]">
      <FeatureIntroSheet intro={FEATURE_INTROS["budget-templates"]} isOpen={budgetTemplates.isOpen} onOpenChange={budgetTemplates.onOpenChange} />
      {usesIOS26NativeHeader() ? <Stack.Screen options={{ title: "Budget Templates", headerLargeTitle: false, headerBackButtonDisplayMode: "minimal", headerShown: true, headerRight: () => (<FeatureIntroButton key="intro" title="Budget Templates" onPress={budgetTemplates.open} />) }} /> : <StandardHeader
        title="Budget Templates"
        leading={<BackButton />}
        centered
        bottom={lifeStageBottom}
        actions={[<FeatureIntroButton key="intro" title="Budget Templates" onPress={budgetTemplates.open} />]}
      />}
      {usesIOS26NativeHeader() ? <View style={{ paddingTop: getStandardHeaderBodyOffsetTop(insets.top) }}>{lifeStageBottom}</View> : null}

      <RefreshStatus refreshing={refreshing} />
      <FlashList
        data={filteredTemplates}
        keyExtractor={(t) => t.id}
        renderItem={renderTemplateRow}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: usesIOS26NativeHeader() ? 8 : getStandardHeaderWithBottomBodyOffsetTop(insets.top) + 8,
          paddingBottom: 32,
          gap: 16,
        }}
        ListHeaderComponent={
          <PullRefreshRow pullY={pullY} refreshing={refreshing} />
        }
        onScroll={onPullScroll}
        scrollEventThrottle={16}
        refreshControl={
          <PullRefreshControl
            pullY={pullY} scrollY={pullScrollY}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        }
        ListEmptyComponent={
          !loading ? (
            <Animated.View entering={FadeInDown.duration(300)}>
              <Card className="items-center">
                <Text className="text-slate-500 text-center text-sm" style={{ fontFamily: "Figtree-Regular" }}>
                  No templates found for this filter.
                </Text>
              </Card>
            </Animated.View>
          ) : null
        } {...headerScrollIndicator}
      />

      <Dialog isOpen={applyModalVisible} onOpenChange={(open) => !open && closeApplyModal()}>
        <Dialog.Portal>
          <Dialog.Overlay className="bg-black/65" />
          <Dialog.Content
            className="max-w-[360px] w-full rounded-2xl overflow-hidden bg-[rgba(18,22,33,0.98)] p-0"
            style={applyModalStyles.contentShadow}
          >
            <Dialog.Close
              variant="ghost"
              className="absolute top-4 right-4 w-10 h-10 rounded-full z-10 bg-slate-600/60 border border-slate-500/50"
              iconProps={{ size: 20, color: "#e2e8f0" }}
              onPress={closeApplyModal}
              isDisabled={isApplying}
            />
            <View style={applyModalStyles.content}>
              <View style={applyModalStyles.header}>
                <View style={[applyModalStyles.iconWrap, { backgroundColor: "rgba(16, 185, 129, 0.2)" }]}>
                  <LayoutTemplate size={22} color="#10b981" />
                </View>
                <Text numberOfLines={2} style={applyModalStyles.headerTitle}>
                  Apply Template
                </Text>
              </View>
              <Text style={applyModalStyles.description}>
                {selectedTemplate
                  ? `Apply "${selectedTemplate.name}"? This will update your budget allocation to ${allocationPreview}.`
                  : "—"}
              </Text>

              {isApplying ? (
                <View style={applyModalStyles.loaderRow}>
                  <ActivityIndicator size="large" color="#22C55E" />
                  <Text className="text-slate-400 text-sm mt-3" style={{ fontFamily: "Figtree-Regular" }}>
                    Saving…
                  </Text>
                </View>
              ) : (
                <View className="gap-3">
                  <Button
                    variant="primary"
                    size="md"
                    onPress={handleConfirmApply}
                    className="w-full h-12 rounded-xl bg-emerald-500"
                  >
                    <Button.Label className="text-slate-900 font-semibold">Apply</Button.Label>
                  </Button>
                  <Button
                    variant="ghost"
                    size="md"
                    onPress={closeApplyModal}
                    className="w-full h-12 rounded-xl bg-slate-600/80 border-0"
                  >
                    <Button.Label className="text-black font-semibold">Cancel</Button.Label>
                  </Button>
                </View>
              )}
            </View>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog>
    </View>
  );
}

const applyModalStyles = StyleSheet.create({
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
    paddingTop: 28,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#f1f5f9",
    flex: 1,
    textAlign: "left",
  },
  description: {
    fontSize: 15,
    color: "#94a3b8",
    lineHeight: 22,
    marginBottom: 16,
    textAlign: "left",
  },
  loaderRow: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
  },
});

// Filter Chip Component
const FilterChip = React.memo(function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      className={
        selected
          ? "rounded-full border border-emerald-500 bg-emerald-500 px-4 py-2.5 active:opacity-70"
          : "rounded-full border border-slate-500/30 bg-slate-500/10 px-4 py-2.5 active:opacity-70"
      }
    >
      <Text
        className={selected ? "text-black" : "text-slate-400"}
        style={{ fontFamily: "Figtree-Medium", fontSize: 14 }}
      >
        {label}
      </Text>
    </Pressable>
  );
});

// Template Card Component
const TemplateCard = React.memo(function TemplateCard({
  template,
  onApply,
  onPreview,
  delay,
}: {
  template: BudgetTemplate;
  onApply: (template: BudgetTemplate) => void;
  onPreview: (template: BudgetTemplate) => void;
  delay: number;
}) {
  const allocation = formatAllocation(template.needsPct, template.wantsPct, template.savingsPct);

  return (
    <Animated.View entering={FadeInDown.duration(300).delay(delay)} className={'py-2'}>
      <Card className="gap-4">
        {/* Header */}
        <View className="flex-row justify-between items-start">
          <View className="flex-1 mr-3">
            <Text className="text-white text-lg mb-1.5" style={{ fontFamily: "Figtree-Bold", letterSpacing: -0.3 }}>
              {template.name}
            </Text>
            {template.isDefault && (
              <View className="flex-row items-center gap-1 py-1 px-2 rounded-xl bg-emerald-500/10 self-start">
                <CheckCircle2 size={14} color="#10b981" />
                <Text className="text-emerald-500 text-[11px]" style={{ fontFamily: "Figtree-Medium" }}>
                  Recommended
                </Text>
              </View>
            )}
          </View>
          <Pressable
            onPress={() => onPreview(template)}
            className="min-w-[40px] min-h-[40px] items-center justify-center rounded-full bg-slate-500/5 active:opacity-60"
          >
            <Info size={20} color="#64748B" />
          </Pressable>
        </View>

        {/* Description */}
        <Text className="text-slate-400 text-sm leading-5" style={{ fontFamily: "Figtree-Regular" }} numberOfLines={2}>
          {template.description}
        </Text>

        {/* Allocation Display */}
        <Card tone="accent" padding="sm" className="flex-row justify-between items-center">
          <Text className="text-slate-400 text-[13px]" style={{ fontFamily: "Figtree-Medium" }}>
            Allocation
          </Text>
          <Text className="text-emerald-500 text-xl" style={{ fontFamily: "Figtree-Bold", letterSpacing: -0.5 }}>
            {allocation}
          </Text>
        </Card>

        {/* Breakdown */}
        <View className="gap-2">
          <View className="flex-row items-center gap-2">
            <View className="w-2 h-2 rounded-full bg-red-500" />
            <Text className="text-slate-200 text-[13px]" style={{ fontFamily: "Figtree-Regular" }}>
              Needs: {Math.round(template.needsPct * 100)}%
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            <View className="w-2 h-2 rounded-full bg-amber-500" />
            <Text className="text-slate-200 text-[13px]" style={{ fontFamily: "Figtree-Regular" }}>
              Wants: {Math.round(template.wantsPct * 100)}%
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            <View className="w-2 h-2 rounded-full bg-emerald-500" />
            <Text className="text-slate-200 text-[13px]" style={{ fontFamily: "Figtree-Regular" }}>
              Savings: {Math.round(template.savingsPct * 100)}%
            </Text>
          </View>
        </View>

        {/* Apply Button */}
        <Pressable
          onPress={() => onApply(template)}
          className="flex-row items-center justify-center gap-2 py-3.5 px-5 rounded-xl bg-emerald-500 active:opacity-60"
        >
          <Text className="text-black text-[15px]" style={{ fontFamily: "Figtree-SemiBold" }}>
            Apply Template
          </Text>
          <ChevronRight size={20} color="#000000" />
        </Pressable>
      </Card>
    </Animated.View>
  );
});

