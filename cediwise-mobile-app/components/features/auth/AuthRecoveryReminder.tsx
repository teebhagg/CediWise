import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import { Linking, Platform, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useFocusEffect, useRouter } from "expo-router";
import { ShieldCheck } from "lucide-react-native";
import { Card } from "@/components/Card";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import { getLinkedAuthProviders } from "@/utils/auth";
import { AUTH_PROVIDER_LINKING_RELEASED } from "@/utils/authSunset";
import { useAuthSunsetPhase } from "@/hooks/useAuthSunsetPhase";

const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
const snoozeKey = (userId: string) => `@cediwise_auth_recovery_snooze:${userId}`;

export function AuthRecoveryReminder({ onVisibleChange }: { onVisibleChange?: (visible: boolean) => void }) {
  const { user } = useAuth();
  const router = useRouter();
  const { showInfo } = useAppToast();
  const [eligibleUserId, setEligibleUserId] = useState<string | null>(null);
  const [providerLookupFailed, setProviderLookupFailed] = useState(false);
  const phase = useAuthSunsetPhase();
  const userId = user?.id;
  const userEmail = user?.email ?? "";

  // Unknown counts as snoozed, so the card never flashes before "Later" is read.
  const [snoozed, setSnoozed] = useState(true);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!userId || !userEmail.toLowerCase().includes("cediwise.phone")) {
      return () => { active = false; };
    }
    if (phase === "before-announcement") {
      return () => { active = false; };
    }
    void AsyncStorage.getItem(snoozeKey(userId))
      .catch(() => null)
      .then((until) => { if (active) setSnoozed(Number(until) > Date.now()); });
    setProviderLookupFailed(false);
    void getLinkedAuthProviders(userId).then((result) => {
      if (!active) return;
      setProviderLookupFailed(!result.success);
      setEligibleUserId(
        !result.success || (!result.providers.google && !result.providers.apple)
          ? userId
          : null,
      );
    });
    return () => { active = false; };
  }, [phase, userEmail, userId]));

  const visible = !!userId &&
    eligibleUserId === userId &&
    userEmail.toLowerCase().includes("cediwise.phone") &&
    phase !== "before-announcement" &&
    !snoozed;
  useEffect(() => { onVisibleChange?.(visible); }, [onVisibleChange, visible]);

  if (!visible) return null;
  const retired = phase === "otp-retired";
  const providerOptions = Platform.OS === "ios" ? "Google or Apple" : "Google";
  const canConnect = AUTH_PROVIDER_LINKING_RELEASED && !providerLookupFailed;

  const title = providerLookupFailed
    ? "Let's check your account"
    : retired ? "Add a backup sign-in" : "Keep your account safe";
  const when = retired ? "Phone sign-in has ended." : "Phone sign-in ends on 1 February 2027.";
  const body = providerLookupFailed
    ? "We couldn't check how you can get back in. Our team can help."
    : canConnect
      ? `${when} Add ${providerOptions} so you never lose your budget.`
      : `${when} Our team can help you keep your budget within reach.`;

  const contactSupport = () => {
    void Linking.openURL("mailto:joshua.ansah@cediwise.app?subject=CediWise%20account%20recovery")
      .catch(() => showInfo("Email us", "joshua.ansah@cediwise.app"));
  };

  return (
    <Card tone="accent" padding="md" className="gap-4">
      <View className="flex-row items-start gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-full bg-emerald-500/20">
          <ShieldCheck color="#34D399" size={22} />
        </View>
        <View className="min-w-0 flex-1 gap-1">
          <Text accessibilityRole="header" className="text-lg font-semibold text-white">{title}</Text>
          <Text className="text-base leading-6 text-slate-300">{body}</Text>
        </View>
      </View>
      <View className="gap-1">
        <PrimaryButton
          onPress={canConnect ? () => router.push("/profile/security" as never) : contactSupport}
          accessibilityLabel={canConnect
            ? "Open account security to add a backup sign-in"
            : "Email CediWise support about your account"}
        >
          {canConnect ? "Add backup sign-in" : "Get help"}
        </PrimaryButton>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Remind me about account recovery in 7 days"
          onPress={() => {
            setSnoozed(true);
            void AsyncStorage.setItem(snoozeKey(userId), String(Date.now() + SNOOZE_MS)).catch(() => undefined);
          }}
          className="min-h-[44px] items-center justify-center py-2"
        >
          <Text className="text-sm font-medium text-slate-400">Remind me next week</Text>
        </Pressable>
      </View>
    </Card>
  );
}
