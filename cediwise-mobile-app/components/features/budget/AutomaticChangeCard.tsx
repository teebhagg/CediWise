import moment from "moment";
import { StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { useAutomationUndo } from "@/hooks/useAutomation";
import type { AutomaticChange } from "@/utils/automaticChanges";

/** One thing the app did by itself, why, and a way to take it back. */
export function AutomaticChangeCard({ change }: { change: AutomaticChange }) {
  const { busy, undoRollover, undoBill } = useAutomationUndo();
  return (
    <Card padding="sm">
      <Text style={[projectStyles.body, projectStyles.strong]}>{change.title}</Text>
      <Text style={projectStyles.body}>{change.why}</Text>
      <View style={styles.foot}>
        <Text style={projectStyles.small}>{moment(change.at).format("D MMMM YYYY")}</Text>
        {change.undone ? <Text style={projectStyles.small}>Undone</Text> : change.canUndo ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Undo: ${change.title}`} disabled={busy} style={projectStyles.linkRow}
            onPress={() => void (change.kind === "rollover" ? undoRollover(change.item) : undoBill(change.item))}>
            <Text style={projectStyles.link}>Undo</Text>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  foot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 48, marginBottom: -8 },
});
