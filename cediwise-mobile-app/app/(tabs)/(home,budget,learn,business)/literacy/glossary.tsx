import { DEFAULT_BOTTOM_HEIGHT } from "@/components/CediWiseHeader";
/**
 * Financial Glossary Screen
 * Route: /literacy/glossary
 *
 * FR-SRC-005: searchable, alphabetically indexed glossary
 * FR-SRC-006: 75 terms (≥ 60 required)
 * FR-SRC-007: tapping a term opens a bottom sheet with full definition
 */

import { AppTextField } from "@/components/AppTextField";
import { BackButton } from "@/components/BackButton";
import {
  DEFAULT_EXPANDED_HEIGHT,
  DEFAULT_STANDARD_HEIGHT,
  ExpandedHeader,
} from "@/components/CediWiseHeader";
import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import {
  getGlossarySections,
  type GlossaryTerm,
} from "@/constants/glossary";
import { useLiteracyContent } from "@/hooks/useLiteracyContent";
import { useAppToast } from "@/hooks/useAppToast";
import * as Haptics from "expo-haptics";
import { ChevronRight, ExternalLink, Search, X } from "lucide-react-native";
import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, SectionList, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import Animated, {
  FadeInDown,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getExpandedHeaderNativeScrollPaddingTop,
  getNativeExpandedHeaderSnapProps,
  getNativeHeaderScrollInsetAdjustmentBehavior,
  usesIOS26NativeHeader,
} from "@/utils/screenHeaderInsets";
import { useExpandedHeaderScroll } from "@/components/header/useExpandedHeaderScroll";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";

// ─── Glossary Term Card ───────────────────────────────────────────────────────

const TermCard = memo(function TermCard({
  term,
  onPress,
  index,
}: {
  term: GlossaryTerm;
  onPress: (t: GlossaryTerm) => void;
  index: number;
}) {
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index * 20, 160)).duration(200)}>
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onPress(term);
        }}
        accessibilityRole="button"
        accessibilityLabel={term.term}
        accessibilityHint="Opens full definition"
        style={({ pressed }) => [
          styles.termCard,
          pressed && styles.termCardPressed,
        ]}
      >
        <View style={styles.termCardContent}>
          <Text style={styles.termName}>{term.term}</Text>
          {term.full_form && (
            <Text style={styles.termFullForm}>{term.full_form}</Text>
          )}
          <Text style={styles.termDefinitionPreview} numberOfLines={2}>
            {term.definition}
          </Text>
        </View>
        <ChevronRight size={16} color="#475569" />
      </Pressable>
    </Animated.View>
  );
});

// ─── Term Detail Modal (bottom-anchored sheet) ────────────────────────────────

function TermDetailModal({
  term,
  onClose,
}: {
  term: GlossaryTerm | null;
  onClose: () => void;
}) {
  const { showError } = useAppToast();

  const handleOpenSource = useCallback(async () => {
    const url = term?.source?.url;
    if (!url) return;
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        showError("Link not supported", "Unable to open this source.");
        return;
      }
      await Linking.openURL(url);
    } catch {
      showError("Link failed", "Unable to open this source.");
    }
  }, [term?.source?.url, showError]);

  return (
    <CustomBottomSheet
      title={term?.term ?? ""}
      description={term?.full_form ?? undefined}
      isOpen={!!term}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {term ? (
        <View style={styles.sheetScrollContent}>
          <Text style={styles.sheetDefinition}>{term.definition}</Text>

          {term.module_tags && term.module_tags.length > 0 && (
            <View style={styles.sheetTagsRow}>
              {term.module_tags.map((tag) => (
                <View key={tag} style={styles.sheetTag}>
                  <Text style={styles.sheetTagText}>{tag}</Text>
                </View>
              ))}
            </View>
          )}

          {term.source && (
            <Pressable
              style={styles.sheetSource}
              onPress={handleOpenSource}
              accessibilityRole="button"
              accessibilityLabel={`Open source: ${term.source.label}`}
              accessibilityHint="Opens the reference link in your browser"
            >
              <Text style={styles.sheetSourceLabel}>
                Source: {term.source.label}
              </Text>
              {term.source.url && <ExternalLink size={13} color="#64748b" />}
            </Pressable>
          )}
        </View>
      ) : null}
    </CustomBottomSheet>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────
const AnimatedSectionList = Animated.createAnimatedComponent(SectionList);

export default function GlossaryScreen() {
  const { glossary } = useLiteracyContent();
  const headerScrollIndicator = useHeaderScrollIndicator(DEFAULT_BOTTOM_HEIGHT);
  const [query, setQuery] = useState("");
  const [selectedTerm, setSelectedTerm] = useState<GlossaryTerm | null>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const insets = useSafeAreaInsets();
  const { scrollY, scrollHandler, expandedHeight, headerInsetTop } = useExpandedHeaderScroll();

  const filtered = useMemo(() => {
    if (!query.trim()) return glossary;
    const q = query.toLowerCase();
    return glossary.filter((t) =>
      `${t.term} ${t.full_form ?? ""} ${t.definition} ${t.tags.join(" ")}`
        .toLowerCase()
        .includes(q),
    );
  }, [query, glossary]);

  const sections = useMemo(() => getGlossarySections(filtered), [filtered]);

  const glossaryItemSeparator = useCallback(
    () => <View style={styles.separator} />,
    [],
  );
  const glossarySectionSeparator = useCallback(
    () => <View style={styles.sectionSeparator} />,
    [],
  );

  const handleTermPress = useCallback((term: GlossaryTerm) => {
    setSelectedTerm(term);
  }, []);

  const renderGlossaryItem = useCallback(
    ({ item, index }: { item: GlossaryTerm; index: number }) => (
      <TermCard
        term={item}
        onPress={handleTermPress}
        index={index % 10}
      />
    ),
    [handleTermPress],
  );

  const renderGlossarySectionHeader = useCallback(
    ({ section }: { section: { letter: string } }) => (
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionLetter}>{section.letter}</Text>
      </View>
    ),
    [],
  );

  const clearSearch = () => {
    setQuery("");
    inputRef.current?.blur();
  };

  const searchBar = (
    <View style={{ width: "100%", paddingHorizontal: 20 }}>
      <AppTextField
        containerClassName="w-full"
        prefixIcon={<Search size={16} color="#64748b" />}
        suffixIcon={
          query.length > 0 && (
            <Pressable
              onPress={clearSearch}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
            >
              <X size={15} color="#64748b" />
            </Pressable>
          )
        }
        placeholder="Search terms..."
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
        autoCorrect={true}
        autoCapitalize="none"
      />
    </View>
  );

  return (
    <KeyboardAvoidingView
      collapsable={usesIOS26NativeHeader() ? false : undefined}
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ExpandedHeader
        scrollY={scrollY}
        title="Financial Glossary"
        subtitle={`${glossary.length} terms tailored for Ghana`}
        centered={false}
        leading={<BackButton />}
        bottom={searchBar}
      />

      {/* Search bar pinned below header if not scrolling? No, within ScrollView for glossary usually works best if it's part of header, but here it's better at top of list */}

      {/* Result count when searching */}
      {/* {query.length > 0 && (
        <Text style={[styles.resultCount, { marginTop: 10 }]}>
          {filtered.length} result{filtered.length !== 1 ? "s" : ""} for &quot;
          {query}&quot;
        </Text>
      )} */}

      {/* Alphabetical section list */}
      {sections.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            No terms match &quot;{query}&quot;
          </Text>
          <Pressable
            onPress={clearSearch}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
          >
            <Text style={styles.clearText}>Clear search</Text>
          </Pressable>
        </View>
      ) : (
        <AnimatedSectionList
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          snapToOffsets={usesIOS26NativeHeader() ? undefined : [0, expandedHeight - DEFAULT_STANDARD_HEIGHT]}
          snapToEnd={false}
          decelerationRate="fast"
          {...getNativeExpandedHeaderSnapProps(expandedHeight)}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          sections={sections}
          keyExtractor={(item: any) => item.id}
          stickySectionHeadersEnabled
          renderSectionHeader={renderGlossarySectionHeader as never}
          renderItem={renderGlossaryItem as never}
          ItemSeparatorComponent={glossaryItemSeparator}
          SectionSeparatorComponent={glossarySectionSeparator}
          removeClippedSubviews={Platform.OS === "android"}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingTop: getExpandedHeaderNativeScrollPaddingTop(headerInsetTop, {
                expandedHeight,
                contentGap: 60,
              }),
            },
          ]}
          contentInsetAdjustmentBehavior={getNativeHeaderScrollInsetAdjustmentBehavior()}
          showsVerticalScrollIndicator={false} {...headerScrollIndicator}
        />
      )}

      {/* Term detail modal */}
      <TermDetailModal
        term={selectedTerm}
        onClose={() => setSelectedTerm(null)}
      />
    </KeyboardAvoidingView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000000",
  },
  nav: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 4,
  },

  // Header
  header: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    gap: 4,
  },
  headerIconRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerTitle: {
    fontSize: 22,
    fontFamily: "Figtree-Bold",
    color: "#f1f5f9",
  },
  headerSubtitle: {
    fontSize: 13,
    fontFamily: "Figtree-Regular",
    color: "#64748b",
  },

  // Search
  searchWrap: {
    // width: "fill",
    paddingHorizontal: 20,
    paddingBottom: 8,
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
    paddingVertical: 11,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Figtree-Regular",
    color: "#f1f5f9",
    padding: 0,
  },
  resultCount: {
    fontSize: 12,
    fontFamily: "Figtree-Regular",
    color: "#64748b",
    paddingHorizontal: 20,
    marginBottom: 4,
  },

  // Section list
  sectionHeader: {
    backgroundColor: "#000000",
    paddingHorizontal: 20,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.05)",
  },
  sectionLetter: {
    fontSize: 13,
    fontFamily: "Figtree-Bold",
    color: "#C9A84C",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  listContent: {
    paddingBottom: 48,
  },

  // Term cards
  termCard: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: "#000000",
    gap: 12,
  },
  termCardPressed: {
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  termCardContent: {
    flex: 1,
    gap: 2,
  },
  termName: {
    fontSize: 15,
    fontFamily: "Figtree-Bold",
    color: "#f1f5f9",
  },
  termFullForm: {
    fontSize: 12,
    fontFamily: "Figtree-Regular",
    color: "#C9A84C",
    marginBottom: 2,
  },
  termDefinitionPreview: {
    fontSize: 13,
    fontFamily: "Figtree-Regular",
    color: "#64748b",
    lineHeight: 19,
  },
  separator: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.05)",
    marginLeft: 20,
  },
  sectionSeparator: {
    height: 4,
  },

  // Empty state
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  emptyText: {
    fontSize: 15,
    fontFamily: "Figtree-Regular",
    color: "#64748b",
  },
  clearText: {
    fontSize: 14,
    fontFamily: "Figtree-Medium",
    color: "#2D9B5A",
  },

  // Term detail modal
  sheetScrollContent: {
    padding: 20,
    gap: 16,
  },
  sheetDefinition: {
    fontSize: 15,
    fontFamily: "Figtree-Regular",
    color: "#cbd5e1",
    lineHeight: 24,
  },
  sheetTagsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  sheetTag: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  sheetTagText: {
    fontSize: 12,
    fontFamily: "Figtree-Regular",
    color: "#94a3b8",
  },
  sheetSource: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  sheetSourceLabel: {
    fontSize: 12,
    fontFamily: "Figtree-Regular",
    color: "#64748b",
    fontStyle: "italic",
  },
});
