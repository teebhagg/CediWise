import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { Stack, useRouter } from "expo-router";
import { ChevronRight, Sparkles } from "lucide-react-native";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Card } from "@/components/Card";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { Pressable } from "@/components/PlatformPressable";
import { WHATS_NEW_ENTRIES, type WhatsNewEntry } from "@/constants/featureGuides";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { trackWhatsNew } from "@/utils/whatsNewAnalytics";

/** Every announced feature, newest first. Reading here changes no saved state. */
export default function WhatsNewHistoryScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const openEntry = (entry: WhatsNewEntry) => {
    trackWhatsNew("opened", entry, "history");
    router.push(`${entry.route}?replay=1` as never);
  };

  return (
    <View className="flex-1 bg-background">
      {usesIOS26NativeHeader() ? <Stack.Screen options={{ title: "What’s new", headerLargeTitle: false, headerBackButtonDisplayMode: "minimal" }} /> : <StandardHeader title="What’s new" leading={<BackButton />} />}
      <ScrollView
        contentContainerStyle={{
          paddingTop: getStandardHeaderBodyOffsetTop(insets.top) + 16,
          paddingHorizontal: 20,
          paddingBottom: Math.max(insets.bottom, 16) + 24,
          gap: 12,
        }}
        showsVerticalScrollIndicator={false} {...headerScrollIndicator}
      >
        {WHATS_NEW_ENTRIES.map((entry) => (
          <Pressable
            key={entry.key}
            onPress={() => openEntry(entry)}
            accessibilityRole="button"
            accessibilityLabel={`${entry.title}, version ${entry.version}`}
          >
            <Card className="flex-row items-center gap-3">
              <View className="h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/15">
                <Sparkles size={19} color="#34D399" />
              </View>
              <View className="min-w-0 flex-1">
                <Text className="text-xs font-medium text-slate-400">
                  Version {entry.version}
                </Text>
                <Text className="mt-0.5 text-base font-semibold text-white">
                  {entry.title}
                </Text>
                <Text className="mt-1 text-sm leading-5 text-slate-300">
                  {entry.body}
                </Text>
              </View>
              <ChevronRight size={18} color="#64748B" />
            </Card>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
