import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import { Linking, Platform, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { useFocusEffect, useRouter } from "expo-router";
import { Card } from "@/components/Card";
import { useAuth } from "@/hooks/useAuth";
import { getLinkedAuthProviders } from "@/utils/auth";
import { AUTH_PROVIDER_LINKING_RELEASED } from "@/utils/authSunset";
import { useAuthSunsetPhase } from "@/hooks/useAuthSunsetPhase";

const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
const snoozeKey = (userId: string) => `@cediwise_auth_recovery_snooze:${userId}`;

export function AuthRecoveryReminder({ onVisibleChange }: { onVisibleChange?: (visible: boolean) => void }) {
  const { user } = useAuth();
  const router = useRouter();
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

  return (
    <Card tone="accent" padding="sm" className="gap-2">
      <Text accessibilityRole="header" className="text-emerald-100 font-semibold">
        {retired ? "Add a backup sign-in method" : "Protect access to your account"}
      </Text>
      <Text className="text-slate-200 text-sm leading-5">
        {providerLookupFailed
          ? "We couldn't confirm your connected recovery methods. Contact CediWise support to check your account."
          : !AUTH_PROVIDER_LINKING_RELEASED
          ? retired
            ? "Phone sign-in is no longer offered in this app. If you still need to connect a recovery sign-in or cannot access your account, contact CediWise support."
            : "Phone sign-in is scheduled to end on 1 February 2027. Contact CediWise support for recovery guidance while provider linking is being prepared."
          : retired
            ? `Phone sign-in has ended. Connect ${providerOptions} so you can get back into CediWise if you lose access to your phone.`
            : `Phone sign-in ends on 1 February 2027. Connect ${providerOptions} in Account security before then to help recover this same account.`}
      </Text>
      <View className="flex-row flex-wrap items-center gap-4">
        {AUTH_PROVIDER_LINKING_RELEASED && !providerLookupFailed ? <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open account security to connect a recovery sign-in"
          onPress={() => router.push("/profile/security" as never)}
          hitSlop={12}
          className="self-start min-h-[44px] px-2 py-2"
        >
          <Text className="text-emerald-300 font-semibold">Open account security</Text>
        </Pressable> : null}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Contact CediWise support about account recovery"
          onPress={() => { void Linking.openURL("mailto:joshua.ansah@cediwise.app?subject=CediWise%20account%20recovery").catch(() => undefined); }}
          hitSlop={12}
          className="self-start min-h-[44px] px-2 py-2"
        >
          <Text className="text-emerald-300 font-semibold">Contact support: joshua.ansah@cediwise.app</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Remind me about account recovery in 7 days"
          onPress={() => {
            setSnoozed(true);
            void AsyncStorage.setItem(snoozeKey(userId), String(Date.now() + SNOOZE_MS)).catch(() => undefined);
          }}
          hitSlop={12}
          className="self-start min-h-[44px] px-2 py-2"
        >
          <Text className="text-slate-300">Later</Text>
        </Pressable>
      </View>
    </Card>
  );
}
