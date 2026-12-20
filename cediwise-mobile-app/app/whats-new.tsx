import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { WHATS_NEW_ENTRIES, type WhatsNewEntry } from "@/constants/featureGuides";
import { useAuth } from "@/hooks/useAuth";
import { getLocalFeatureGuideStates, setFeatureGuideState, type FeatureGuideStates } from "@/utils/featureGuideState";
import { pendingWhatsNewEntries } from "@/utils/featureGuideStateCore";
import { router, useFocusEffect } from "expo-router";
import { ChevronRight, Sparkles } from "lucide-react-native";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";

/** Every feature announced since the account's last update, newest first. */
export default function WhatsNewListScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [states, setStates] = useState<FeatureGuideStates | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      void getLocalFeatureGuideStates(userId, WHATS_NEW_ENTRIES.map((e) => e.key)).then(setStates);
    }, [userId]),
  );

  // Keep one stable order: sections re-sorting after each open made rows jump under the finger.
  const pending = states ? pendingWhatsNewEntries({ entries: WHATS_NEW_ENTRIES, states }) : [];

  const open = (entry: WhatsNewEntry) => {
    if (userId) {
      void setFeatureGuideState(userId, entry.key, entry.revision, "completed").then(() =>
        getLocalFeatureGuideStates(userId, WHATS_NEW_ENTRIES.map((e) => e.key)).then(setStates),
      );
    }
    router.push(entry.route as never);
  };

  const renderRow = (entry: WhatsNewEntry, isNew: boolean) => (
    <Pressable key={entry.key} onPress={() => open(entry)} accessibilityRole="button" accessibilityLabel={entry.title}>
      <Card tone="default" padding="sm" className="flex-row items-center gap-3">
        <Sparkles size={20} color={isNew ? "#34D399" : "#64748B"} />
        <View className="flex-1 gap-1">
          <Text className="text-white font-semibold text-base">{entry.title}</Text>
          <Text className="text-slate-400 text-sm">{entry.body}</Text>
        </View>
        {isNew ? <Text className="text-emerald-400 text-xs font-semibold">NEW</Text> : null}
        <ChevronRight size={18} color="#64748B" />
      </Card>
    </Pressable>
  );

  return (
    <>
      <StandardHeader title="What's new" leading={<BackButton />} centered />
      <ScrollView style={{ backgroundColor: "black" }} contentContainerStyle={{ padding: 16, gap: 12, paddingTop: getStandardHeaderBodyOffsetTop(insets.top) }}>
        {WHATS_NEW_ENTRIES.map((entry) => renderRow(entry, pending.includes(entry)))}
      </ScrollView>
    </>
  );
}
