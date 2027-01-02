import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import { PathCheckStep } from "@/components/features/literacy/path/PathCheckStep";
import { PathDoStep } from "@/components/features/literacy/path/PathDoStep";
import { PathKnowStep } from "@/components/features/literacy/path/PathKnowStep";
import { PathResultStep } from "@/components/features/literacy/path/PathResultStep";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { PrimaryButton } from "@/components/PrimaryButton";
import { getStepTitle, isPathStep } from "@/constants/learningPaths";
import { useAuth } from "@/hooks/useAuth";
import { syncPathReminders, useLearningPath } from "@/hooks/useLearningPaths";
import { followUpDate, stepAfter } from "@/utils/learningPathProgress";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { Redirect, router, useLocalSearchParams, type Href } from "expo-router";
import moment from "moment";
import { useEffect, useRef } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function LearningPathStepScreen() {
  const insets = useSafeAreaInsets();
  const headerScrollIndicator = useHeaderScrollIndicator();
  const { user } = useAuth();
  const { pathId, step } = useLocalSearchParams<{ pathId: string; step: string }>();
  const { path, record, ready, change } = useLearningPath(pathId);
  const scroll = useRef<ScrollView>(null);
  /** Where the answer sits, once there is one. */
  const stepTop = useRef(0);
  const answerTop = useRef<number | null>(null);
  const headerBottom = getStandardHeaderBodyOffsetTop(insets.top);

  // Typing is left alone. Closing the keyboard brings the answer into view.
  useEffect(() => {
    const closed = Keyboard.addListener("keyboardDidHide", () => {
      if (answerTop.current !== null) scroll.current?.scrollTo({ y: stepTop.current + answerTop.current - headerBottom, animated: true });
    });
    return () => closed.remove();
  }, [headerBottom]);

  if (!path || !isPathStep(step)) return <Redirect href={path ? `/literacy/path/${path.id}` : "/literacy/paths"} />;
  const next = stepAfter(path, step);

  const moveOn = () => {
    change((now) => (now.visited.includes(step) ? now : { ...now, visited: [...now.visited, step] }));
    if (next) router.replace(`/literacy/path/${path.id}/${next}` as Href);
    else router.back();
  };

  return (
    <View className="flex-1 bg-black">
      <StandardHeader title={path.title} leading={<BackButton />} centered />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "android" ? "height" : undefined}>
        <ScrollView
          ref={scroll}
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: 20, paddingTop: headerBottom, paddingBottom: insets.bottom + 32, gap: 28,
          }}
          {...headerScrollIndicator}
        >
          <Text accessibilityRole="header" style={projectStyles.title}>{getStepTitle(path, step)}</Text>
          {step === "know" ? <PathKnowStep path={path} /> : null}
          {step === "check" ? (
            <View onLayout={(event) => { stepTop.current = event.nativeEvent.layout.y; }}>
              <PathCheckStep
                onAnswerTop={(top) => { answerTop.current = top; }}
                path={path}
                inputs={record.inputs}
                onInput={(id, value) => change((now) => ({ ...now, inputs: { ...now.inputs, [id]: value } }))}
              />
            </View>
          ) : null}
          {step === "do" ? (
            <PathDoStep
              path={path}
              done={record.tasks}
              onToggle={(id) => change((now) => ({
                ...now, tasks: now.tasks.includes(id) ? now.tasks.filter((task) => task !== id) : [...now.tasks, id],
              }))}
            />
          ) : null}
          {step === "result" ? (
            <PathResultStep
              path={path}
              outcome={record.outcome}
              onChoose={(outcome) => {
                const today = moment().format("YYYY-MM-DD");
                change((now) => ({ ...now, outcome: { id: outcome.id, on: today, followUpOn: followUpDate(outcome, today) } }));
                if (user?.id) void syncPathReminders(user.id);
              }}
            />
          ) : null}
          <PrimaryButton disabled={!ready || (step === "result" && !record.outcome)} onPress={moveOn}>
            {next ? `Next: ${getStepTitle(path, next)}` : "Done"}
          </PrimaryButton>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
