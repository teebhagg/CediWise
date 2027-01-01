import { BackButton } from "@/components/BackButton";
import { StandardHeader } from "@/components/CediWiseHeader";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { RentDetailsForm } from "@/components/features/moneyProjects/RentDetailsForm";
import { RentProjectHome } from "@/components/features/moneyProjects/RentProjectHome";
import { RentSetup, type SetupStep } from "@/components/features/moneyProjects/RentSetup";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { useRentProject, type ProjectDetails } from "@/hooks/useRentProject";
import { useProfileVitalsStore } from "@/stores/profileVitalsStore";
import { getPostHogOptional } from "@/utils/analytics/posthogClientRef";
import type { SavingsSource } from "@/utils/moneyProjects/rentAdvance";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const PREVIOUS: Record<SetupStep, SetupStep | null> = { rent: null, know: "rent", plan: "know", budget: "plan" };

/** Records only which step was reached, never an amount. */
const track = (step: string) => {
  getPostHogOptional()?.capture(ANALYTICS_EVENTS.moneyProjectStep, { project: "rent_advance", step });
};

export default function RentAdvanceScreen() {
  const insets = useSafeAreaInsets();
  const rent = useRentProject();
  const knownRent = useProfileVitalsStore((store) => store.vitals?.rent) || null;
  const [step, setStep] = useState<SetupStep>("rent");
  // Held here because each setup step is mounted afresh as it fades in.
  const [details, setDetails] = useState<ProjectDetails | null>(null);
  const [takeFrom, setTakeFrom] = useState<SavingsSource | null>(null);
  const [editing, setEditing] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const { project, plan } = rent;
  const view = !project ? step : editing ? "edit" : "home";

  // Entries can change on the budget screens, so read them again on return.
  const { refresh } = rent;
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [view]);

  // Back goes one step back through setup before it leaves the screen.
  const previous = project ? null : PREVIOUS[step];
  const goBack = editing ? () => setEditing(false) : previous ? () => setStep(previous) : undefined;
  const goBackRef = useRef(goBack);
  useEffect(() => { goBackRef.current = goBack; });
  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!goBackRef.current) return false;
      goBackRef.current();
      return true;
    });
    return () => subscription.remove();
  }, []));

  return (
    <View className="flex-1 bg-black">
      <StandardHeader title="Rent advance" leading={<BackButton onPress={goBack} />} centered />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "android" ? "height" : undefined}>
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: getStandardHeaderBodyOffsetTop(insets.top), paddingBottom: insets.bottom + 40 }}
        >
          {!rent.ready ? (
            rent.loadFailed ? (
              <View style={{ gap: 16 }}>
                <Text style={projectStyles.body}>We couldn’t check for a project you’ve already started. Check your connection and try again.</Text>
                <PrimaryButton onPress={() => void rent.refresh()}>Try again</PrimaryButton>
              </View>
            ) : <ActivityIndicator color="#34D399" accessibilityLabel="Loading your project" />
          ) : (
            <Animated.View key={view} entering={FadeIn.duration(180)}>
              {!project || !plan ? (
                <RentSetup rent={rent} knownRent={knownRent} details={details} onDetails={setDetails} takeFrom={takeFrom} onTakeFrom={setTakeFrom} step={step} onStep={setStep} track={track} />
              ) : editing ? (
                <View style={{ gap: 24 }}>
                  <Text accessibilityRole="header" style={projectStyles.title}>Change your plan</Text>
                  <RentDetailsForm
                    initial={project}
                    submitLabel="Save changes"
                    onSubmit={(details) => { void rent.update(details).then(() => setEditing(false)); }}
                  />
                </View>
              ) : (
                <RentProjectHome rent={rent} project={project} plan={plan} onEdit={() => setEditing(true)} track={track} />
              )}
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
