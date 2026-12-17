import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { ShieldCheck } from "lucide-react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BackButton } from "@/components/BackButton";
import { DEFAULT_STANDARD_HEIGHT, StandardHeader } from "@/components/CediWiseHeader";
import { getStandardHeaderBodyOffsetTop } from "@/utils/screenHeaderInsets";
import { Pressable } from "@/components/PlatformPressable";
import { Card } from "@/components/Card";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/utils/supabase";
import { useAIAnalysisStore } from "@/stores/aiAnalysisStore";
import { useAIChatShellStore } from "@/stores/aiChatShellStore";
import { cancelAIGeneratedExpenseReminders } from "@/services/notifications";

const POLICY_VERSION = "2026-12-11-v1";

export default function AIPrivacyScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const { showError, showSuccess } = useAppToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [consented, setConsented] = useState(false);
  const [memory, setMemory] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);

  const userId = user?.id;
  const loadConsent = useCallback(async () => {
    await Promise.resolve();
    if (!userId || !supabase) {
      setLoading(false);
      setLoadError("Sign in to manage AI privacy settings.");
      return;
    }
    setLoading(true);
    const { data, error } = await supabase.from("ai_privacy_consents")
      .select("policy_version,consented")
      .eq("user_id", userId)
      .maybeSingle();
    setLoading(false);
    if (error) {
      setLoadError("AI privacy settings are temporarily unavailable. Try again later.");
      return;
    }
    setLoadError(null);
    setConsented(data?.policy_version === POLICY_VERSION && data?.consented === true);
  }, [userId]);

  useEffect(() => {
    if (!consented || !supabase) return;
    void supabase.functions.invoke("ai-consent", { body: { memory: true } })
      .then(({ data }) => setMemory(typeof data?.memory_md === "string" ? data.memory_md : ""));
  }, [consented]);

  useEffect(() => {
    void Promise.resolve().then(loadConsent);
  }, [loadConsent]);

  const updateConsent = async (consent: boolean) => {
    if (!supabase || saving) return;
    setSaving(true);
    const { data, error } = await supabase.functions.invoke("ai-consent", {
      body: { consent, policy_version: consent ? POLICY_VERSION : undefined },
    });
    if (error || data?.consented !== consent) {
      setSaving(false);
      showError("Could not update AI privacy setting", "Your current setting was not changed. Please try again.");
      return;
    }
    setConsented(consent);
    let localRemindersCancelled = true;
    if (!consent && user?.id) {
      await AsyncStorage.removeItem(`cediwise_ai_analysis_${user.id}`).catch(() => undefined);
      useAIAnalysisStore.getState().clear();
      useAIChatShellStore.getState().resetForLogout();
      localRemindersCancelled = await cancelAIGeneratedExpenseReminders();
    }
    setSaving(false);
    if (!localRemindersCancelled) {
      showError(
        "AI assistance is disabled, but a reminder remains",
        "This device could not cancel every scheduled AI reminder. Remove CediWise expense reminders in iOS Notification Settings.",
      );
      return;
    }
    showSuccess(
      consent ? "AI assistance enabled" : "AI assistance disabled",
      consent ? "Your financial context may now be sent to Groq for your AI request." : "Stored AI history, memory, cache, and usage data were deleted, and scheduled AI reminders were canceled.",
    );
  };

  return (
    <View className="flex-1 bg-black">
      <StandardHeader
        title="AI privacy"
        leading={<BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))} />}
        centered
      />
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingTop: getStandardHeaderBodyOffsetTop(insets.top, DEFAULT_STANDARD_HEIGHT), paddingBottom: insets.bottom + 40 }}>
        <Card tone="accent" padding="md" className="gap-3">
          <View className="flex-row items-center gap-2">
            <ShieldCheck color="#34D399" size={21} />
            <Text className="text-emerald-100 font-semibold">Your choice controls AI processing</Text>
          </View>
          <Text className="text-slate-200 text-sm leading-6">
            When enabled, the financial context needed for a request, such as budget categories, totals, recent transactions, or the text you send to AI chat, may be sent to Groq. This includes background AI budget nudges and weekly reminders when those notifications are enabled. Groq may retain or access inference data for reliability and abuse monitoring for up to 30 days. CediWise retains AI chat history, generated memory, and related context for up to 90 days.
          </Text>
          <Text className="text-slate-300 text-sm leading-6">
            AI responses are educational decision support. Review them before acting; they are not financial, investment, or tax determinations. You can withdraw consent here at any time. Withdrawal deletes stored AI chat history, memory, cached analysis, and daily AI usage records, and removes identifying links from retained AI cost records.
          </Text>
          <Text className="text-slate-400 text-xs leading-5">
            A minimal record of your consent choice and policy version is kept for accountability until your account is deleted. The month-to-date AI provider-cost total may remain linked to your account through the end of the current calendar month so withdrawing and re-enabling cannot reset the monthly usage ceiling; it is then deleted.
          </Text>
        </Card>

        {consented && memory ? (
          <Card padding="md" className="gap-2">
            <Text accessibilityRole="header" className="text-white font-semibold">What CediWise AI remembers about you</Text>
            <Text selectable className="text-slate-300 text-sm leading-6">{memory}</Text>
          </Card>
        ) : null}

        {loading ? <ActivityIndicator color="#34D399" /> : null}
        {loadError ? (
          <Card tone="warning" padding="md" className="gap-3">
            <Text className="text-amber-100 text-sm leading-6">{loadError}</Text>
            <Pressable onPress={() => { void loadConsent(); }} accessibilityRole="button" hitSlop={12} className="self-start min-h-[44px] px-2 py-2">
              <Text className="text-emerald-300 font-semibold">Try again</Text>
            </Pressable>
          </Card>
        ) : null}
        {!loading && !loadError ? (
          <>
            <Text className="text-slate-300 text-sm">Current status: <Text className={consented ? "text-emerald-300 font-semibold" : "text-amber-300 font-semibold"}>{consented ? "Enabled" : "Off"}</Text></Text>
            {consented ? (
              <PrimaryButton loading={saving} onPress={() => { void updateConsent(false); }}>Turn off AI assistance</PrimaryButton>
            ) : (
              <PrimaryButton loading={saving} onPress={() => { void updateConsent(true); }}>I agree and enable AI assistance</PrimaryButton>
            )}
            <Text className="text-slate-500 text-xs leading-5">Policy version {POLICY_VERSION}</Text>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
