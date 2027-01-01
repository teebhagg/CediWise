import { CheckList } from "@/components/features/literacy/CheckList";
import { SourceLink } from "@/components/features/literacy/SourceLink";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { Pressable } from "@/components/PlatformPressable";
import type { LearningPath } from "@/constants/learningPaths";
import { useAppToast } from "@/hooks/useAppToast";
import * as Haptics from "expo-haptics";
import { Check, Phone } from "lucide-react-native";
import { Linking, StyleSheet, Text, View } from "react-native";

/** The real-world actions, ticked off as they happen. */
export function PathDoStep({ path, done, onToggle }: { path: LearningPath; done: string[]; onToggle: (id: string) => void }) {
  const { showInfo } = useAppToast();
  return (
    <View style={{ gap: 28 }}>
      <View style={{ gap: 20 }}>
        {path.tasks.map((task) => {
          const checked = done.includes(task.id);
          return (
            <View key={task.id}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                accessibilityLabel={task.text}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  onToggle(task.id);
                }}
                hitSlop={8}
                style={({ pressed }) => [styles.task, pressed && styles.pressed]}
              >
                <View style={[styles.box, checked && styles.boxChecked]}>
                  {checked ? <Check size={18} color="#000000" strokeWidth={3} /> : null}
                </View>
                <Text style={[projectStyles.body, styles.text, checked && styles.textChecked]}>{task.text}</Text>
              </Pressable>
              <View style={styles.links}>
                {task.call ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      Linking.openURL(`tel:${task.call!.number}`).catch(() => showInfo("Can’t call from here", `Dial ${task.call!.number} on your phone.`));
                    }}
                    style={({ pressed }) => [styles.call, pressed && styles.pressed]}
                  >
                    <Phone size={18} color="#34D399" />
                    <Text style={projectStyles.link}>{task.call.label}</Text>
                  </Pressable>
                ) : null}
                <SourceLink source={task.source} />
              </View>
            </View>
          );
        })}
      </View>
      {path.bring ? <CheckList title="Have these ready" items={path.bring} /> : null}
    </View>
  );
}

const BOX = 28;

const styles = StyleSheet.create({
  task: { flexDirection: "row", gap: 14, minHeight: 32 },
  pressed: { opacity: 0.7 },
  box: { width: BOX, height: BOX, borderRadius: BOX / 2, borderWidth: 2, borderColor: "#64748B", alignItems: "center", justifyContent: "center" },
  boxChecked: { backgroundColor: "#10B981", borderColor: "#10B981" },
  text: { flex: 1, color: "#F1F5F9", paddingTop: 2 },
  textChecked: { color: "#94A3B8" },
  links: { marginLeft: BOX + 14 },
  call: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 8, minHeight: 48 },
});
