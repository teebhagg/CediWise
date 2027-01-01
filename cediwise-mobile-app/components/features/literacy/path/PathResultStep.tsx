import { Card } from "@/components/Card";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { Pressable } from "@/components/PlatformPressable";
import type { LearningPath, PathOutcome } from "@/constants/learningPaths";
import type { PathRecord } from "@/stores/learningPathsStore";
import { longDate } from "@/utils/moneyProjects/format";
import * as Haptics from "expo-haptics";
import { StyleSheet, Text, View } from "react-native";

/** What came of it. The answer decides the next move, and when to look again. */
export function PathResultStep({ path, outcome, onChoose }: {
  path: LearningPath;
  outcome: PathRecord["outcome"];
  onChoose: (outcome: PathOutcome) => void;
}) {
  const chosen = path.outcomes.find((item) => item.id === outcome?.id);
  return (
    <View style={{ gap: 24 }}>
      <Text style={projectStyles.heading}>{path.question}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={path.question} style={{ gap: 8 }}>
        {path.outcomes.map((item) => {
          const selected = item.id === chosen?.id;
          return (
            <Pressable
              key={item.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={item.label}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                onChoose(item);
              }}
              style={({ pressed }) => [styles.option, selected && styles.selected, pressed && styles.pressed]}
            >
              <Text style={[styles.label, selected && styles.labelSelected]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {chosen ? (
        <View accessible accessibilityLiveRegion="polite">
          <Card style={{ gap: 8 }}>
            <Text style={projectStyles.heading}>{chosen.title}</Text>
            <Text style={projectStyles.body}>{chosen.advice}</Text>
            {outcome?.followUpOn ? (
              <Text style={projectStyles.small}>Check back on {longDate(outcome.followUpOn)}. We’ll remind you if reminders are on.</Text>
            ) : null}
          </Card>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  option: { minHeight: 56, justifyContent: "center", paddingHorizontal: 20, paddingVertical: 14, borderRadius: 28, backgroundColor: "#1E293B" },
  selected: { backgroundColor: "#10B981" },
  pressed: { opacity: 0.8 },
  label: { color: "#F1F5F9", fontFamily: "Figtree-Medium", fontSize: 16, lineHeight: 22 },
  labelSelected: { color: "#000000" },
});
