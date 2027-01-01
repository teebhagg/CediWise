import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { StandardHeader } from "@/components/CediWiseHeader";
import { StepRoute } from "@/components/features/literacy/StepRoute";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { PrimaryButton } from "@/components/PrimaryButton";
import { getStepTitle, SOURCES_CHECKED, type LearningPath, type PathStepId } from "@/constants/learningPaths";
import { useLearningPath } from "@/hooks/useLearningPaths";
import { getPathProgress } from "@/utils/learningPathProgress";
import { longDate, plural } from "@/utils/moneyProjects/format";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function stepDetail(path: LearningPath, step: PathStepId) {
  if (step === "know") return `${plural(path.facts.length, "fact")}, each with its source`;
  if (step === "check") return path.check.title;
  if (step === "do") return plural(path.tasks.length, "action");
  return "Get your next move";
}

export default function LearningPathScreen() {
  const insets = useSafeAreaInsets();
  const { pathId } = useLocalSearchParams<{ pathId: string }>();
  const { path, record, ready } = useLearningPath(pathId);
  const paddingTop = getStandardHeaderBodyOffsetTop(insets.top);

  if (!path) {
    return (
      <View className="flex-1 bg-black px-5">
        <StandardHeader title="Learning path" leading={<BackButton />} centered />
        <View style={{ paddingTop, gap: 24 }}>
          <Text style={projectStyles.body}>This learning path has been replaced.</Text>
          <PrimaryButton onPress={() => router.replace("/literacy/paths")}>See all paths</PrimaryButton>
        </View>
      </View>
    );
  }

  const { outcome, next, started, finished, isDone } = getPathProgress(path, record);
  const hrefFor = (step: PathStepId) => `/literacy/path/${path.id}/${step}` as Href;
  const target = next ?? path.order[0];

  return (
    <View className="flex-1 bg-black">
      <StandardHeader title="Learning path" leading={<BackButton />} centered />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop, paddingBottom: insets.bottom + 32, gap: 32 }}>
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={projectStyles.title}>{path.title}</Text>
          <Text style={projectStyles.body}>{path.description}</Text>
        </View>

        {outcome ? (
          <Card style={{ gap: 8 }}>
            <Text style={projectStyles.heading}>{outcome.title}</Text>
            <Text style={projectStyles.body}>{outcome.advice}</Text>
            {record.outcome?.followUpOn ? (
              <Text style={projectStyles.small}>Check back on {longDate(record.outcome.followUpOn)}</Text>
            ) : null}
          </Card>
        ) : null}

        <StepRoute
          nextId={next ?? undefined}
          steps={path.order.map((step) => ({
            id: step, title: getStepTitle(path, step), detail: stepDetail(path, step), href: hrefFor(step), done: isDone(step),
          }))}
        />

        <PrimaryButton disabled={!ready} onPress={() => router.push(hrefFor(target))} accessibilityHint={`Opens ${getStepTitle(path, target)}`}>
          {finished ? "Go through it again" : outcome && next === "result" ? "Record what happened" : started ? "Continue" : "Start"}
        </PrimaryButton>
        <Text style={projectStyles.small}>
          Sources last checked on {longDate(SOURCES_CHECKED)}. This is general information, not advice for your own case. What you enter stays on this phone.
        </Text>
      </ScrollView>
    </View>
  );
}
