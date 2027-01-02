import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import { CheckList } from "@/components/features/literacy/CheckList";
import { ProgressLoadNotice } from "@/components/features/literacy/ProgressLoadNotice";
import { StepRoute } from "@/components/features/literacy/StepRoute";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { PrimaryButton } from "@/components/PrimaryButton";
import { MODULES } from "@/constants/literacy";
import { useLessons } from "@/hooks/useLessons";
import { useProgress } from "@/hooks/useProgress";
import type { Lesson } from "@/types/literacy";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** The module's lessons in teaching order, then any added since the app was built. */
function getModuleLessons(lessons: Lesson[], moduleId: string, order: readonly string[]) {
  const position = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  return lessons.filter((lesson) => lesson.module === moduleId).sort((a, b) => position(a.id) - position(b.id));
}

export default function ModuleOverviewScreen() {
  const insets = useSafeAreaInsets();
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { moduleId } = useLocalSearchParams<{ moduleId: string }>();
  const { lessons: allLessons, loading } = useLessons();
  const { isCompleted, loadStatus, loadError, lastLoadedAt, refetch } = useProgress();
  const module = MODULES.find((m) => m.id === moduleId);
  const paddingTop = getStandardHeaderBodyOffsetTop(insets.top);

  if (!module) {
    return (
      <View className="flex-1 bg-black px-5">
        <StandardHeader title="Module" leading={<BackButton />} centered />
        <Text style={[projectStyles.body, { paddingTop }]}>We couldn’t find this module. Go back and choose another one.</Text>
      </View>
    );
  }

  const lessons = getModuleLessons(allLessons, module.id, module.lessonIds);
  const progressKnown = loadStatus === "loaded" || lastLoadedAt !== null;
  const done = lessons.filter((lesson) => isCompleted(lesson.id)).length;
  const minutes = lessons.reduce((sum, lesson) => sum + lesson.duration_minutes, 0);
  const finished = lessons.length > 0 && done === lessons.length;
  const next = lessons.find((lesson) => !isCompleted(lesson.id));
  const status = !progressKnown
    ? loadStatus === "error" ? "Progress unavailable" : "Loading your progress…"
    : done === 0
      ? `${lessons.length} lessons, ${minutes} min of reading`
      : `${done} of ${lessons.length} lessons finished`;

  return (
    <View className="flex-1 bg-black">
      <StandardHeader title="Module" leading={<BackButton />} centered />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop, paddingBottom: insets.bottom + 40, gap: 32 }} {...headerScrollIndicator}>
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={projectStyles.title}>{module.title}</Text>
          <Text style={projectStyles.body}>{module.description}</Text>
          {lessons.length > 0 ? (
            <Text style={[projectStyles.small, progressKnown && done > 0 && { color: "#34D399" }]}>{status}</Text>
          ) : null}
        </View>

        {loadStatus === "error" ? (
          <ProgressLoadNotice loadStatus={loadStatus} loadError={loadError} lastLoadedAt={lastLoadedAt} onRetry={() => void refetch()} />
        ) : null}

        {lessons.length === 0 ? (
          loading ? (
            <ActivityIndicator color="#34D399" accessibilityLabel="Loading lessons" />
          ) : (
            <Text style={projectStyles.body}>There are no lessons here yet. Check back after an update, or open another module.</Text>
          )
        ) : (
          <>
            <PrimaryButton
              disabled={!progressKnown}
              onPress={() => router.push(next ? `/literacy/lesson/${next.id}` : `/literacy/module-complete?moduleId=${module.id}`)}
              accessibilityHint={next ? `Opens ${next.title}` : undefined}
            >
              {finished ? "See what you covered" : done > 0 ? "Continue" : "Start"}
            </PrimaryButton>
            <StepRoute
              nextId={progressKnown ? next?.id : undefined}
              steps={lessons.map((lesson) => ({
                id: lesson.id,
                title: lesson.title,
                detail: `${lesson.duration_minutes} min`,
                href: `/literacy/lesson/${lesson.id}` as const,
                done: isCompleted(lesson.id),
              }))}
            />
          </>
        )}
        <CheckList title="What you’ll learn" items={module.learning_objectives} />
      </ScrollView>
    </View>
  );
}
