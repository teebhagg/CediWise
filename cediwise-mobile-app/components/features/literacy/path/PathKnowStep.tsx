import { SourceLink } from "@/components/features/literacy/SourceLink";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { Pressable } from "@/components/PlatformPressable";
import type { LearningPath } from "@/constants/learningPaths";
import { LESSON_MAP } from "@/constants/lessons";
import { router } from "expo-router";
import { Text, View } from "react-native";

/** The few rules this task depends on, each with the page it came from. */
export function PathKnowStep({ path }: { path: LearningPath }) {
  const lesson = path.lessonId ? LESSON_MAP[path.lessonId] : undefined;
  return (
    <View style={{ gap: 24 }}>
      {path.facts.map((fact) => (
        <View key={fact.text}>
          <Text style={[projectStyles.body, { fontSize: 18, lineHeight: 27, color: "#F1F5F9" }]}>{fact.text}</Text>
          <SourceLink source={fact.source} />
        </View>
      ))}
      {lesson ? (
        <Pressable accessibilityRole="link" accessibilityHint={lesson.title} onPress={() => router.push(`/literacy/lesson/${lesson.id}`)} style={projectStyles.linkRow}>
          <Text style={projectStyles.link}>Read the full lesson</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
