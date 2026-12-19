/**
 * Learn (Financial Literacy) Tab
 *
 * FR-SRC-001: Search bar across lessons, modules, and glossary terms
 * FR-SRC-002: Results grouped by type
 * FR-SRC-003: Synonym expansion (momo, susu, bog…)
 * FR-SRC-005: Glossary shortcut card
 */

import { Card } from "@/components/Card";
import {
  DEFAULT_EXPANDED_HEIGHT,
  DEFAULT_STANDARD_HEIGHT,
  ExpandedHeader,
} from "@/components/CediWiseHeader";
import { ModuleCard } from "@/components/features/literacy/ModuleCard";
import { ProgressLoadNotice } from "@/components/features/literacy/ProgressLoadNotice";
import { BundledContentFreshness } from "@/components/features/literacy/BundledContentFreshness";
import { LearningPathsButton } from "@/components/features/literacy/LearningPathsButton";
import { ScamGameButton } from "@/components/features/literacy/ScamGameButton";
import { ButtonText } from "@/components/ButtonText";
import {
  getExpandedHeaderNativeScrollPaddingTop,
  getNativeExpandedHeaderSnapProps,
  getNativeHeaderScrollInsetAdjustmentBehavior,
  usesIOS26NativeHeader,
} from "@/utils/screenHeaderInsets";
import { useExpandedHeaderScroll } from "@/components/header/useExpandedHeaderScroll";
import { LEVEL_LABELS, MODULES } from "@/constants/literacy";
import { GLOSSARY } from "@/constants/glossary";
import type { ModuleDifficulty } from "@/types/literacy";
import { useConnectivity } from "@/hooks/useConnectivity";
import { useLessons } from "@/hooks/useLessons";
import { useProgress } from "@/hooks/useProgress";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { BookMarked, ChevronRight, WifiOff } from "lucide-react-native";
import React, { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { TourZone, } from "react-native-lumen";
import { useTourScrollRef } from "@/hooks/useTourScrollRef";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { NativeLargeTitleSubtitle } from "@/components/header/NativeTabStack";

// ─── Main Tab Screen ──────────────────────────────────────────────────────────

export default function LiteracyScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { isConnected } = useConnectivity();
  const { loading } = useLessons();
  const { setScrollRef } = useTourScrollRef();
  const { isCompleted, loadStatus, loadError, lastLoadedAt, refetch } = useProgress();
  const progressAvailable = loadStatus === "loaded" || lastLoadedAt !== null;
  const progressLabel = loadStatus === "loading" ? "Loading progress…" : "Progress unavailable";
  const insets = useSafeAreaInsets();
  const { scrollY, scrollHandler, expandedHeight, headerInsetTop } = useExpandedHeaderScroll({ nativeTabTitle: true });

  const renderModuleItem = useCallback(
    ({
      item: module,
      index,
    }: {
      item: (typeof MODULES)[number];
      index: number;
    }) => {
      const completedCount = module.lessonIds.filter((id) =>
        isCompleted(id),
      ).length;
      const totalCount = module.lessonIds.length;
      const card = (
        <ModuleCard
          module={module}
          completedCount={completedCount}
          totalCount={totalCount}
          progressAvailable={progressAvailable}
          progressLabel={progressLabel}
          index={index}
        />
      );
      if (index === 0) {
        return (
          <TourZone
            stepKey="literacy-lessons"
            name="Lessons"
            description="Take lessons on budgeting, saving, and more. Tap a module to start."
            shape="rounded-rect"
            borderRadius={12}
            style={{ width: "100%" }}>
            <View collapsable={false}>{card}</View>
          </TourZone>
        );
      }
      return card;
    },
    [isCompleted, progressAvailable, progressLabel],
  );

  return (
    <View style={styles.root} collapsable={false}>
      <ExpandedHeader
        nativeTabTitle
        scrollY={scrollY}
        title="Learn"
        subtitle="Financial literacy tailored for Ghana"
        expandedCentered={false}
        actions={[
          isConnected === false && (
            <View
              key="offline"
              className="mr-1 px-2 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 flex-row items-center gap-1">
              <WifiOff size={12} color="#FCA5A5" />
              <Text className="text-red-300 font-medium text-[10px]">Offline</Text>
            </View>
          ),
        ].filter(Boolean)}
      />
      <Animated.ScrollView
        ref={setScrollRef}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        snapToOffsets={usesIOS26NativeHeader() ? undefined : [0, expandedHeight - DEFAULT_STANDARD_HEIGHT]}
        snapToEnd={false}
        decelerationRate="fast"
        {...getNativeExpandedHeaderSnapProps(expandedHeight)}
        style={styles.homeScroll}
        contentContainerStyle={[
          styles.homeContent,
          {
            paddingTop: usesIOS26NativeHeader() ? 12 : getExpandedHeaderNativeScrollPaddingTop(headerInsetTop, {
              expandedHeight,
              contentGap: 12,
            }),
            paddingBottom: insets.bottom + 100,
            gap: 24,
          },
        ]}
        contentInsetAdjustmentBehavior={usesIOS26NativeHeader() ? "automatic" : getNativeHeaderScrollInsetAdjustmentBehavior()}
        showsVerticalScrollIndicator={false} {...headerScrollIndicator}>
        <NativeLargeTitleSubtitle text="Financial literacy tailored for Ghana" />
        <View style={{ gap: 24 }}>
          <ProgressLoadNotice
            loadStatus={loadStatus}
            loadError={loadError}
            lastLoadedAt={lastLoadedAt}
            onRetry={() => void refetch()}
          />

          <BundledContentFreshness />
          <LearningPathsButton />
          <ScamGameButton />

          {/* Glossary shortcut */}
          <TourZone
            stepKey="literacy-glossary"
            name="Glossary Shortcuts"
            description={`${GLOSSARY.length} Ghana-specific terms, A–Z. Tap to browse the financial glossary.`}
            shape="rounded-rect"
            borderRadius={16}
            style={{ width: "100%" }}>
            <Animated.View
              collapsable={false}
              entering={FadeInDown.delay(120).duration(300).springify()}>
              <Pressable
                className="w-full"
                style={({ pressed }) => pressed && styles.glossaryCardPressed}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  router.push("/literacy/glossary");
                }}
                hitSlop={8}>
                <Card tone="warning" padding="sm" style={styles.glossaryCard}>
                <View style={styles.glossaryCardLeft}>
                  <BookMarked size={20} color="#C9A84C" />
                  <View style={styles.glossaryCardText}>
                    <ButtonText style={styles.glossaryCardTitle}>
                      Financial Glossary
                    </ButtonText>
                    <ButtonText style={styles.glossaryCardSubtitle}>
                      {GLOSSARY.length} Ghana-specific terms, A–Z
                    </ButtonText>
                  </View>
                </View>
                <ChevronRight size={18} color="#C9A84C" />
                </Card>
              </Pressable>
            </Animated.View>
          </TourZone>

          {/* Section label */}
          <Animated.View
            collapsable={false}
            entering={FadeInDown.delay(160).duration(300).springify()}
            style={styles.modulesHeader}>
            <Text style={styles.modulesLabel}>Modules</Text>
            <Text style={styles.modulesCount}>
              {MODULES.length} available
            </Text>
          </Animated.View>

          {/* Module cards — grouped by complexity level */}
          {loading ? (
            <View style={styles.loadingState}>
              <Text style={styles.loadingText}>Loading...</Text>
            </View>
          ) : (
            (() => {
              const levelOrder: ModuleDifficulty[] = [
                "foundational",
                "intermediate",
                "advanced",
              ];
              const grouped = levelOrder.reduce(
                (acc, level) => {
                  acc[level] = MODULES.filter((m) => m.level === level);
                  return acc;
                },
                {} as Record<string, typeof MODULES>,
              );
              // Track global index for staggered rendering
              let globalIndex = 0;
              return levelOrder.map((level) => {
                const modules = grouped[level];
                if (modules.length === 0) return null;
                const section = (
                  <View key={level} style={{ width: "100%", gap: 12 }}>
                    <Animated.View
                      collapsable={false}
                      entering={FadeInDown.delay(Math.min(globalIndex * 30, 150)).duration(220)}
                      style={styles.levelHeader}>
                      <Text style={styles.levelLabel}>
                        {LEVEL_LABELS[level]}
                      </Text>
                    </Animated.View>
                    {modules.map((module) => {
                      const idx = globalIndex++;
                      return (
                        <View key={module.id} style={{ width: "100%" }}>
                          {renderModuleItem({ item: module, index: idx })}
                        </View>
                      );
                    })}
                  </View>
                );
                return section;
              });
            })()
          )}
        </View>
      </Animated.ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  moduleStack: {
    width: "100%",
    gap: 16,
  },
  root: {
    flex: 1,
    backgroundColor: "#000000",
  },

  // Header
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 2,
  },
  headerTitle: {
    fontSize: 28,
    fontFamily: "Figtree-Bold",
    color: "#f1f5f9",
  },
  headerSubtitle: {
    fontSize: 14,
    fontFamily: "Figtree-Regular",
    color: "#64748b",
  },

  // Search
  searchWrap: {
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Figtree-Regular",
    color: "#f1f5f9",
    padding: 0,
  },

  // Home view
  homeScroll: { flex: 1 },
  homeContent: {
    paddingHorizontal: 20,
    paddingBottom: 120,
    gap: 16,
  },

  // Glossary shortcut card
  glossaryCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  glossaryCardPressed: { opacity: 0.8 },
  glossaryCardLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  glossaryCardText: { gap: 2 },
  glossaryCardTitle: {
    fontSize: 15,
    fontFamily: "Figtree-Bold",
    color: "#f1f5f9",
  },
  glossaryCardSubtitle: {
    fontSize: 12,
    fontFamily: "Figtree-Regular",
    color: "#94a3b8",
  },

  // Modules section
  modulesHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
    marginBottom: 2,
  },
  levelHeader: {
    marginTop: 4,
    marginBottom: 12,
  },
  levelLabel: {
    fontSize: 13,
    fontFamily: "Figtree-Bold",
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  modulesLabel: {
    fontSize: 13,
    fontFamily: "Figtree-Bold",
    color: "#94a3b8",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  modulesCount: {
    fontSize: 12,
    fontFamily: "Figtree-Regular",
    color: "#475569",
  },
  errorBanner: {
    marginTop: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.35)",
    backgroundColor: "rgba(239,68,68,0.08)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Figtree-Regular",
    color: "#fca5a5",
  },
  errorRetry: {
    fontSize: 12,
    fontFamily: "Figtree-Bold",
    color: "#fecaca",
  },
  loadingState: {
    paddingTop: 40,
    alignItems: "center",
  },
  loadingText: {
    fontSize: 14,
    fontFamily: "Figtree-Regular",
    color: "#64748b",
  },

  // Search results
  resultsScroll: { flex: 1 },
  resultsContent: {
    paddingBottom: 40,
    gap: 4,
  },
  emptySearch: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 32,
  },
  emptySearchText: {
    fontSize: 15,
    fontFamily: "Figtree-Medium",
    color: "#94a3b8",
    textAlign: "center",
  },
  emptySearchHint: {
    fontSize: 13,
    fontFamily: "Figtree-Regular",
    color: "#475569",
    textAlign: "center",
    lineHeight: 19,
  },
  resultGroupLabel: {
    fontSize: 11,
    fontFamily: "Figtree-Bold",
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 12,
    marginBottom: 6,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.07)",
    borderRadius: 12,
    marginBottom: 6,
  },
  resultRowPressed: {
    backgroundColor: "rgba(255,255,255,0.07)",
  },
  resultIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "rgba(45,155,90,0.12)",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  resultIconModule: {
    backgroundColor: "rgba(201,168,76,0.12)",
  },
  resultIconGlossary: {
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  resultContent: {
    flex: 1,
    gap: 2,
  },
  resultTitle: {
    fontSize: 14,
    fontFamily: "Figtree-Medium",
    color: "#e2e8f0",
  },
  termFullForm: {
    fontSize: 11,
    fontFamily: "Figtree-Regular",
    color: "#C9A84C",
  },
  resultMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  resultMetaText: {
    fontSize: 12,
    fontFamily: "Figtree-Regular",
    color: "#64748b",
  },
  resultMetaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: "#334155",
  },
  seeAllGlossary: {
    paddingVertical: 10,
    alignItems: "center",
  },
  seeAllText: {
    fontSize: 13,
    fontFamily: "Figtree-Medium",
    color: "#C9A84C",
  },
});
