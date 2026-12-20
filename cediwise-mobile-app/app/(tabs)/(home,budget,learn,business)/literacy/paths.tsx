import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { LEARNING_PATHS } from "@/constants/learningPaths";
import { radius } from "@/constants/radius";
import { router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StandardHeader } from "@/components/CediWiseHeader";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";

export default function LearningPathsScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-black">
    <StandardHeader title="Learning paths" leading={<BackButton />} centered />
    <ScrollView
      className="flex-1 bg-black"
      contentContainerStyle={{
        paddingTop: getStandardHeaderBodyOffsetTop(insets.top),
        paddingBottom: insets.bottom + 24,
        paddingHorizontal: 20,
      }}
    >
      <Text className="mt-5 text-2xl font-bold text-white">Choose a learning path</Text>
      <Text className="mt-2 text-slate-300">
        Optional guides. Skip any step or keep exploring lessons on your own.
      </Text>
      <View className="mt-5 gap-3">
        {LEARNING_PATHS.map((path) => (
          <Pressable
            key={path.id}
            accessibilityRole="button"
            accessibilityLabel={`${path.title}. Optional learning path`}
            onPress={() => router.push(`/literacy/path/${path.id}`)}
          >
            <Card padding="sm" style={{ borderRadius: radius.input }}>
              <View className="flex-row items-center gap-3">
                <View className="flex-1 gap-1">
                  <Text className="text-white font-medium">{path.title}</Text>
                  <Text className="text-slate-400 text-xs">{path.description}</Text>
                </View>
                <ChevronRight size={18} color="#C9A84C" />
              </View>
            </Card>
          </Pressable>
        ))}
      </View>
    </ScrollView>
    </View>
  );
}
