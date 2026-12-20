import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { StandardHeader } from "@/components/CediWiseHeader";
import { Pressable } from "@/components/PlatformPressable";
import { getLearningPath } from "@/constants/learningPaths";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function LearningPathScreen() {
  const insets = useSafeAreaInsets();
  const { pathId } = useLocalSearchParams<{ pathId: string }>();
  const path = getLearningPath(pathId);
  if (!path) return <View className="flex-1 bg-black px-5"><StandardHeader title="Learning path" leading={<BackButton />} centered /><Text className="text-white" style={{ paddingTop: getStandardHeaderBodyOffsetTop(insets.top) }}>This learning path is unavailable.</Text></View>;
  return <View className="flex-1 bg-black">
    <StandardHeader title={path.title} leading={<BackButton />} centered />
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: getStandardHeaderBodyOffsetTop(insets.top), paddingBottom: insets.bottom + 32 }}>
    <Text className="mt-2 text-slate-300">{path.description}</Text>
    <Text className="mt-3 text-xs text-slate-400">Optional guide · skip any step</Text>
    <View className="mt-5 gap-3">{path.steps.map((step, index) => <Pressable key={`${step.type}-${step.id}`} accessibilityRole="button" onPress={() => router.push(step.type === "lesson" ? `/literacy/lesson/${step.id}` : `/literacy/calculator/${step.id}`)}>
      <Card padding="sm"><View className="flex-row items-center gap-3"><Text className="text-amber-300">{index + 1}</Text><View><Text className="text-white font-medium">{step.title}</Text><Text className="text-slate-400 text-xs">{step.type === "lesson" ? "Lesson" : "Calculator"}</Text></View></View></Card>
    </Pressable>)}</View>
    </ScrollView>
  </View>;
}
