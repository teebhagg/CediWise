import { getStandardHeaderWithBottomBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { DEFAULT_BOTTOM_HEIGHT } from "@/components/CediWiseHeader";

import { AppTextField } from "@/components/AppTextField";
import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import { GlossaryDefinitionSheet } from "@/components/features/literacy/GlossaryDefinitionSheet";
import {
  getGlossarySections,
  type GlossaryTerm,
} from "@/constants/glossary";
import { useLiteracyContent } from "@/hooks/useLiteracyContent";
import * as Haptics from "expo-haptics";
import { ChevronRight, Search, X } from "lucide-react-native";
import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, SectionList, StyleSheet, Text, TextInput, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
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
}: {
  term: GlossaryTerm;
  onPress: (t: GlossaryTerm) => void;
}) {
  return (
    <View>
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
        <ChevronRight size={20} color="#94A3B8" />
      </Pressable>
    </View>
  );
});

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
    ({ item }: { item: GlossaryTerm }) => (
      <TermCard
        term={item}
        onPress={handleTermPress}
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
    <View style={{ width: "100%", paddingHorizontal: 20, paddingTop: 8 }}>
      <AppTextField
        containerClassName="w-full"
        prefixIcon={<Search size={18} color="#94A3B8" />}
        suffixIcon={
          query.length > 0 && (
            <Pressable
              onPress={clearSearch}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
            >
              <X size={18} color="#94A3B8" />
            </Pressable>
          )
        }
        placeholder="Search money terms"
        accessibilityLabel="Search money terms"
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
        autoCorrect={false}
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
      <StandardHeader centered
        title="Glossary"
        leading={<BackButton />}
        bottom={searchBar}
      />

      {/* Alphabetical section list */}
      {sections.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            No terms match “{query}”. Try a shorter word.
          </Text>
          <Pressable
            onPress={clearSearch}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            style={styles.clearButton}
          >
            <Text style={styles.clearText}>Clear search</Text>
          </Pressable>
        </View>
      ) : (
        <AnimatedSectionList
          onScroll={scrollHandler}
          scrollEventThrottle={16}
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
              paddingTop: getStandardHeaderWithBottomBodyOffsetTop(headerInsetTop),
            },
          ]}
          contentInsetAdjustmentBehavior={getNativeHeaderScrollInsetAdjustmentBehavior()}
          showsVerticalScrollIndicator={false} {...headerScrollIndicator}
        />
      )}

      <GlossaryDefinitionSheet
        term={selectedTerm?.term ?? ""}
        fullForm={selectedTerm?.full_form}
        definition={selectedTerm?.definition ?? ""}
        source={selectedTerm?.source}
        moduleIds={selectedTerm?.module_tags}
        visible={selectedTerm !== null}
        onClose={() => setSelectedTerm(null)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  listContent: { paddingBottom: 48 },
  sectionHeader: { backgroundColor: "#000000", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4 },
  sectionLetter: { fontSize: 19, lineHeight: 25, fontFamily: "Figtree-Bold", color: "#34D399" },
  sectionSeparator: { height: 4 },
  termCard: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20, paddingVertical: 14, backgroundColor: "#000000" },
  termCardPressed: { opacity: 0.7 },
  termCardContent: { flex: 1, gap: 2 },
  termName: { fontSize: 17, lineHeight: 23, fontFamily: "Figtree-Medium", color: "#F1F5F9" },
  termFullForm: { fontSize: 14, lineHeight: 20, fontFamily: "Figtree-Regular", color: "#CBD5E1" },
  termDefinitionPreview: { fontSize: 14, lineHeight: 20, fontFamily: "Figtree-Regular", color: "#94A3B8" },
  separator: { height: 1, marginLeft: 20, backgroundColor: "rgba(255,255,255,0.08)" },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 32 },
  emptyText: { fontSize: 16, lineHeight: 24, textAlign: "center", fontFamily: "Figtree-Regular", color: "#CBD5E1" },
  clearButton: { minHeight: 48, justifyContent: "center" },
  clearText: { fontSize: 16, lineHeight: 24, fontFamily: "Figtree-Medium", color: "#34D399" },
});
