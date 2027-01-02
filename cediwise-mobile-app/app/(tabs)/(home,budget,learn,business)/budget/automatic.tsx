import { useEffect } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { AutomaticChangeCard } from "@/components/features/budget/AutomaticChangeCard";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { useAutomationStore } from "@/stores/automationStore";
import { listAutomaticChanges } from "@/utils/automaticChanges";

/** Everything the app did without asking, why, and a way to take it back. */
export default function AutomaticChangesScreen() {
  const insets = useSafeAreaInsets();
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { ready, rollovers, loggedBills } = useAutomationStore();
  useEffect(() => { if (ready) void useAutomationStore.getState().refresh(); }, [ready]);
  const changes = listAutomaticChanges(rollovers, loggedBills);

  return (
    <View style={styles.screen}>
      <StandardHeader title="Done automatically" leading={<BackButton />} centered />
      <ScrollView {...headerScrollIndicator} contentContainerStyle={{
        paddingHorizontal: 20, paddingTop: getStandardHeaderBodyOffsetTop(insets.top), paddingBottom: insets.bottom + 32, gap: 12,
      }}>
        <Text style={[projectStyles.body, styles.intro]}>
          These are notes in your budget. CediWise never moves money in your bank or MoMo.
        </Text>
        {changes.length === 0 ? <Text style={projectStyles.small}>Nothing yet.</Text> : null}
        {changes.map((change) => <AutomaticChangeCard key={`${change.kind}:${change.at}:${change.title}`} change={change} />)}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000000" },
  intro: { marginBottom: 8 },
});
