import { usesIOS26NativeHeader } from "@/utils/screenHeaderInsets";
import { StandardHeader } from "@/components/CediWiseHeader";
import { BackButton } from "@/components/BackButton";
import { FeatureIntroButton } from "@/components/features/guides/FeatureIntroButton";
import { FeatureIntroSheet } from "@/components/features/guides/FeatureIntroSheet";
import { ScamCall } from "@/components/features/literacy/scam/ScamCall";
import { ScamLevelMap } from "@/components/features/literacy/scam/ScamLevelMap";
import { ScamPlay } from "@/components/features/literacy/scam/ScamPlay";
import { ScamResults } from "@/components/features/literacy/scam/ScamResults";
import { useHeaderScrollIndicator } from "@/components/header/useHeaderScrollIndicator";
import { FEATURE_INTROS } from "@/constants/featureIntros";
import type { ScamBest, ScamLevel, ScamLevelId } from "@/constants/scamGame";
import { useAuth } from "@/hooks/useAuth";
import { useFeatureIntro } from "@/hooks/useFeatureIntro";
import { useScamContent } from "@/hooks/useScamContent";
import { flushScamRuns, loadScamBest, saveScamRun, type ScamAnswerRecord } from "@/utils/scamGameRuns";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { reportError } from "@/utils/telemetry";
import { Stack, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type View_ =
  | { name: "levels" }
  | { name: "call" }
  | { name: "play"; level: ScamLevel; run: number; contentVersion: string }
  | { name: "results"; level: ScamLevel; answers: ScamAnswerRecord[] };

const LEVEL_IDS: ScamLevelId[] = [1, 2, 3, 4, 5];

/** Keeps the higher score per level, so a replay cannot lower a saved best. */
function mergeBestByMax(saved: ScamBest, current: ScamBest): ScamBest {
  const merged: ScamBest = { ...saved };
  for (const id of LEVEL_IDS) {
    const score = Math.max(saved[id] ?? -1, current[id] ?? -1);
    if (score >= 0) merged[id] = score;
  }
  return merged;
}

export default function RealOrScamScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const userId = useAuth().user?.id;
  const intro = useFeatureIntro("real-or-scam", userId);
  const headerScrollIndicator = useHeaderScrollIndicator();
  const [view, setView] = useState<View_>({ name: "levels" });
  const [best, setBest] = useState<ScamBest>({});
  const runCount = useRef(0);
  const content = useScamContent();
  const scroll = useRef<ScrollView>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // Send results left over from an offline game, then read what the account has.
    void flushScamRuns(userId)
      .catch(() => undefined)
      .then(() => loadScamBest(userId))
      .then((saved) => {
        if (!cancelled) setBest((current) => mergeBestByMax(saved, current));
      })
      .catch((error) => reportError(error, { feature: "literacy", operation: "load_scam_scores" }));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const show = (next: View_) => {
    setView(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const play = (level: ScamLevel) =>
    show({ name: "play", level, run: (runCount.current += 1), contentVersion: content.version });

  const finish = (level: ScamLevel, answers: ScamAnswerRecord[], durationMs: number, contentVersion: string) => {
    const score = answers.filter((answer) => answer.correct).length;
    setBest((current) => (score > (current[level.id] ?? -1) ? { ...current, [level.id]: score } : current));
    show({ name: "results", level, answers });
    if (userId) {
      void saveScamRun(userId, { level: level.id, answers, durationMs, contentVersion }).catch((error) =>
        reportError(error, { feature: "literacy", operation: "save_scam_run" }),
      );
    }
  };

  const title = view.name === "levels" ? "Real or Scam?" : view.name === "call" ? "The Call" : view.level.name;

  return (
    <View style={{ flex: 1, backgroundColor: "black" }}>
      {/* A swipe mid-level would throw the answers away. */}
      <Stack.Screen options={{ gestureEnabled: view.name === "levels" }} />
      <FeatureIntroSheet intro={FEATURE_INTROS["real-or-scam"]} isOpen={intro.isOpen} onOpenChange={intro.onOpenChange} />
      {usesIOS26NativeHeader() ? <Stack.Screen options={{ title: (title), headerLargeTitle: false, headerBackButtonDisplayMode: "minimal", headerShown: true, headerLeft: () => (<BackButton onPress={() => (view.name === "levels" ? router.back() : show({ name: "levels" }))} />),
        headerRight: () => (<FeatureIntroButton key="intro" title="Real or Scam" onPress={intro.open} />) }} /> : <StandardHeader
        title={title}
        centered
        leading={<BackButton onPress={() => (view.name === "levels" ? router.back() : show({ name: "levels" }))} />}
        actions={[<FeatureIntroButton key="intro" title="Real or Scam" onPress={intro.open} />]}
      />}
      {view.name === "call" ? (
        <ScamCall
          topInset={getStandardHeaderBodyOffsetTop(insets.top)}
          bottomInset={insets.bottom}
          callSigns={content.callSigns}
          reportLines={content.reportLines}
          onDone={() => show({ name: "levels" })}
        />
      ) : view.name === "play" ? (
        <ScamPlay
          key={view.run}
          level={view.level}
          topInset={getStandardHeaderBodyOffsetTop(insets.top)}
          bottomInset={insets.bottom}
          onFinish={(answers, ms) => finish(view.level, answers, ms, view.contentVersion)}
        />
      ) : (
        <ScrollView
          ref={scroll}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: getStandardHeaderBodyOffsetTop(insets.top),
            paddingBottom: insets.bottom + 32,
          }}
          showsVerticalScrollIndicator={false}
          {...headerScrollIndicator}>
          {view.name === "levels" ? <ScamLevelMap levels={content.levels} best={best} onPick={play} onCall={() => show({ name: "call" })} /> : null}
          {view.name === "results" ? (
            <ScamResults
              level={view.level}
              levels={content.levels}
              answers={view.answers}
              onReplay={() => play(view.level)}
              onNext={play}
              onLevels={() => show({ name: "levels" })}
            />
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}
