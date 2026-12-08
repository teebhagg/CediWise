import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { getLearningPath } from "@/constants/learningPaths";
import { router, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";

export default function LearningPathScreen() {
  const { pathId } = useLocalSearchParams<{ pathId: string }>();
  const path = getLearningPath(pathId);
  if (!path) return <View className="flex-1 bg-slate-950 p-6"><BackButton /><Text className="mt-6 text-white">This learning path is unavailable.</Text></View>;
  return <View className="flex-1 bg-slate-950 px-5 pt-14">
    <BackButton />
    <Text className="mt-5 text-2xl font-bold text-white">{path.title}</Text>
    <Text className="mt-2 text-slate-300">{path.description}</Text>
    <Text className="mt-3 text-xs text-slate-400">Optional guide · skip any step</Text>
    <View className="mt-5 gap-3">{path.steps.map((step, index) => <Pressable key={`${step.type}-${step.id}`} accessibilityRole="button" onPress={() => router.push(step.type === "lesson" ? `/literacy/lesson/${step.id}` : `/literacy/calculator/${step.id}`)}>
      <Card padding="sm"><View className="flex-row items-center gap-3"><Text className="text-amber-300">{index + 1}</Text><View><Text className="text-white font-medium">{step.title}</Text><Text className="text-slate-400 text-xs">{step.type === "lesson" ? "Lesson" : "Calculator"}</Text></View></View></Card>
    </Pressable>)}</View>
  </View>;
}
