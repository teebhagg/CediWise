import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Check, ListPlus, Plus } from "lucide-react-native";
import { useCallback, useEffect } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Card } from "@/components/Card";
import { PrimaryButton } from "@/components/PrimaryButton";
import { BATCH_EXPENSE_FEATURE_GUIDE } from "@/constants/featureGuides";
import { useAuth } from "@/hooks/useAuth";
import { setFeatureGuideState } from "@/utils/featureGuideState";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";

const GUIDE_STEPS = [
  {
    icon: Plus,
    title: "Open Expenses",
    body: "Open the screen that lists your expenses.",
  },
  {
    icon: ListPlus,
    title: "Tap the plus button",
    body: "Enter an amount and category, with an optional note and date, then tap Add another.",
  },
  {
    icon: Check,
    title: "Review, then save",
    body: "Check the list and save it all together. Tap an entry to fix it first.",
  },
] as const;

export default function BatchExpensesFeatureGuideScreen() {
  const headerScrollIndicator = useHeaderScrollIndicator();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { replay } = useLocalSearchParams<{ replay?: string }>();
  const isReplay = replay === "1";

  // Reading the guide marks it seen. A replay from history changes nothing.
  useEffect(() => {
    if (!userId || isReplay) return;
    void setFeatureGuideState(
      userId,
      BATCH_EXPENSE_FEATURE_GUIDE.key,
      BATCH_EXPENSE_FEATURE_GUIDE.revision,
      "completed",
    );
  }, [isReplay, userId]);

  const openExpenses = useCallback(() => {
    router.replace("/expenses");
  }, [router]);

  return (
    <View className="flex-1 bg-background">
      {usesIOS26NativeHeader() ? <Stack.Screen options={{
        title: "What’s new",
        headerLargeTitle: false,
        headerBackButtonDisplayMode: "minimal",
      }} /> : <StandardHeader
        title="What’s new"
        leading={<BackButton morphId="batch-expense-guide" />}
      />}
      <ScrollView
        contentContainerStyle={{
          paddingTop: getStandardHeaderBodyOffsetTop(insets.top) + 16,
          paddingHorizontal: 20,
          paddingBottom: Math.max(insets.bottom, 16) + 24,
          gap: 16,
        }}
        showsVerticalScrollIndicator={false} {...headerScrollIndicator}
      >
        <Card className="gap-2 border-emerald-500/20">
          <Text className="text-xs font-semibold uppercase tracking-[1.2px] text-emerald-300">
            Batch expense entry
          </Text>
          <Text className="text-2xl font-bold leading-8 text-white">
            {BATCH_EXPENSE_FEATURE_GUIDE.title}
          </Text>
          <Text className="text-sm leading-6 text-slate-300">
            Add multiple expenses in one visit. Your entries stay separate so each one can have its own category, date and note.
          </Text>
        </Card>

        {GUIDE_STEPS.map(({ icon: Icon, title, body }, index) => (
          <Card key={title} className="flex-row items-start gap-3">
            <View className="h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-400/15">
              <Icon size={19} color="#34D399" />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-xs font-medium text-slate-400">Step {index + 1}</Text>
              <Text className="mt-0.5 text-base font-semibold text-white">{title}</Text>
              <Text className="mt-1 text-sm leading-5 text-slate-300">{body}</Text>
            </View>
          </Card>
        ))}

        <View className="pt-1">
          <PrimaryButton
            onPress={openExpenses}
            accessibilityLabel="Open Expenses"
            accessibilityHint="Opens the Expenses screen, where the plus button adds expenses."
          >
            Open Expenses
          </PrimaryButton>
        </View>
      </ScrollView>
    </View>
  );
}
