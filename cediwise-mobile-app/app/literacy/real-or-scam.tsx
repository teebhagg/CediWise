import { BackButton } from "@/components/BackButton";
import { Card } from "@/components/Card";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { pickScamRound, type ScamVerdict } from "@/constants/scamGame";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function RealOrScamScreen() {
  const insets = useSafeAreaInsets();
  const [round, setRound] = useState(() => pickScamRound());
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<ScamVerdict | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);

  const item = round[index];
  const correct = item !== undefined && answer === item.verdict;

  const choose = (choice: ScamVerdict) => {
    if (answer || !item) return;
    const right = choice === item.verdict;
    setAnswer(choice);
    setScore((value) => value + (right ? 1 : 0));
    setStreak((value) => (right ? value + 1 : 0));
    Haptics.notificationAsync(
      right ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
    ).catch(() => {});
  };

  const next = () => {
    setAnswer(null);
    setIndex((value) => value + 1);
  };

  const restart = () => {
    setRound(pickScamRound());
    setIndex(0);
    setAnswer(null);
    setScore(0);
    setStreak(0);
  };

  return (
    <ScrollView
      className="flex-1 bg-slate-950"
      contentContainerStyle={{
        paddingTop: insets.top + 8,
        paddingBottom: insets.bottom + 24,
        paddingHorizontal: 20,
      }}
    >
      <BackButton />
      <Text className="mt-5 text-2xl font-bold text-white">Real or Scam?</Text>

      {item ? (
        <View className="mt-3 gap-4">
          <Text className="text-slate-400 text-sm">
            Message {index + 1} of {round.length} · Score {score}
            {streak >= 3 ? ` · ${streak} in a row` : ""}
          </Text>
          <Card padding="sm">
            <Text className="text-slate-400 text-xs">From: {item.sender}</Text>
            <Text className="mt-2 text-white text-base">{item.message}</Text>
          </Card>

          {answer === null ? (
            <View className="gap-3">
              <PrimaryButton onPress={() => choose("genuine")}>Looks real</PrimaryButton>
              <SecondaryButton onPress={() => choose("scam")}>It is a scam</SecondaryButton>
            </View>
          ) : (
            <View className="gap-3" accessibilityLiveRegion="polite">
              <Text className={`text-lg font-bold ${correct ? "text-emerald-400" : "text-rose-400"}`}>
                {correct ? "Correct" : "Not quite"}: {item.verdict === "scam" ? "it is a scam" : "it looks real"}
              </Text>
              <Text className="text-slate-300">{item.clue}</Text>
              <PrimaryButton onPress={next}>
                {index + 1 < round.length ? "Next message" : "See my score"}
              </PrimaryButton>
            </View>
          )}
        </View>
      ) : (
        <View className="mt-5 gap-4">
          <Text className="text-white text-lg">
            You got {score} of {round.length}.
          </Text>
          <Text className="text-slate-300">
            When unsure, do not pay, tap or share. Check your own balance and contact your provider.
          </Text>
          <PrimaryButton onPress={restart}>Play again</PrimaryButton>
        </View>
      )}
    </ScrollView>
  );
}
