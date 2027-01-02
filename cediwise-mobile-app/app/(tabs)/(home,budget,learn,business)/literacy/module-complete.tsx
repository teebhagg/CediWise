import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import { CheckList } from "@/components/features/literacy/CheckList";
import { ProgressLoadNotice } from "@/components/features/literacy/ProgressLoadNotice";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { Kwadwo } from "@/components/mascot/Kwadwo";
import { useKwadwoReaction } from "@/components/mascot/useKwadwoReaction";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { MODULES } from "@/constants/literacy";
import { useProgress } from "@/hooks/useProgress";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function CelebratingKwadwo() {
  const mood = useKwadwoReaction("idle", "happy", 600);
  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, []);
  return <Kwadwo mood={mood} size={132} />;
}

/** Shown once every lesson in a module is finished. */
export default function ModuleCompleteScreen() {
  const insets = useSafeAreaInsets();
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { moduleId } = useLocalSearchParams<{ moduleId: string }>();
  const { progress, isCompleted, loadStatus, loadError, lastLoadedAt, refetch } = useProgress();
  const module = MODULES.find((m) => m.id === moduleId);
  const nextModule = MODULES.find((m) => m.id === module?.next_module_id);
  const paddingTop = getStandardHeaderBodyOffsetTop(insets.top);

  if (!module) {
    return (
      <View className="flex-1 bg-black px-5">
        <StandardHeader title="Module" leading={<BackButton />} centered />
        <Text style={[projectStyles.body, { paddingTop }]}>We couldn’t find this module. Go back and choose another one.</Text>
      </View>
    );
  }

  const scores = module.lessonIds.map((id) => progress[id]?.quizScore).filter((score): score is number => score != null);
  const average = scores.length > 0 ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 100) : null;
  const known = loadStatus === "loaded" || lastLoadedAt !== null;
  // A link can open this page early, so it only celebrates what is really finished.
  const left = module.lessonIds.filter((id) => !isCompleted(id)).length;

  return (
    <View className="flex-1 bg-black">
      <StandardHeader title="Module" leading={<BackButton />} centered />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop, paddingBottom: insets.bottom + 40, gap: 32 }} {...headerScrollIndicator}>
        {!known ? (
          loadStatus === "error"
            ? <ProgressLoadNotice loadStatus={loadStatus} loadError={loadError} lastLoadedAt={lastLoadedAt} onRetry={() => void refetch()} />
            : <ActivityIndicator color="#34D399" accessibilityLabel="Loading your progress" />
        ) : left > 0 ? (
          <View style={{ gap: 24 }}>
            <View style={{ gap: 8 }}>
              <Text accessibilityRole="header" style={projectStyles.title}>{module.title}</Text>
              <Text style={projectStyles.body}>{left === 1 ? "You have 1 lesson left in this module." : `You have ${left} lessons left in this module.`}</Text>
            </View>
            <PrimaryButton onPress={() => router.replace(`/literacy/${module.id}`)}>Go to the lessons</PrimaryButton>
          </View>
        ) : (
          <>
            <View style={{ alignItems: "center", gap: 8 }}>
              <CelebratingKwadwo />
              <Text accessibilityRole="header" style={[projectStyles.title, { textAlign: "center", marginTop: 8 }]}>You finished {module.title}</Text>
              {average !== null ? (
                <Text style={[projectStyles.body, { textAlign: "center" }]}>
                  Your quizzes averaged <Text style={projectStyles.strong}>{average}%</Text>.{average < 70 ? " Retake any quiz to go over the tricky parts." : ""}
                </Text>
              ) : null}
            </View>
            <CheckList title="What you covered" items={module.learning_objectives} />
            <View style={{ gap: 16 }}>
              {nextModule ? (
                <View style={{ gap: 4 }}>
                  <Text accessibilityRole="header" style={projectStyles.heading}>Next: {nextModule.title}</Text>
                  <Text style={projectStyles.body}>{nextModule.description}</Text>
                </View>
              ) : null}
              <View style={{ gap: 12 }}>
                <PrimaryButton onPress={() => (nextModule ? router.replace(`/literacy/${nextModule.id}`) : router.dismissTo("/(tabs)/(learn)"))}>
                  {nextModule ? "Start the next module" : "Back to Learn"}
                </PrimaryButton>
                <SecondaryButton onPress={() => router.replace(`/literacy/${module.id}`)}>Go over this module again</SecondaryButton>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
