import { useCallback, useEffect, useState } from "react";
import { Linking as NativeLinking, Platform, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowLeft, CheckCircle2, ShieldCheck } from "lucide-react-native";
import { Pressable } from "@/components/PlatformPressable";
import { Card } from "@/components/Card";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import {
  getLinkedAuthProviders,
  isAppleSignInEnvironmentSupported,
  linkAppleIdentity,
  linkGoogleIdentity,
  type LinkedAuthProviders,
} from "@/utils/auth";
import { toUserFacingMessage } from '@/utils/plainErrorMessage';

export default function AccountSecurityScreen() {
  const router = useRouter();
  const { user, refreshAuth } = useAuth();
  const { showError, showSuccess } = useAppToast();
  const [providers, setProviders] = useState<LinkedAuthProviders | null>(null);
  const [providersUserId, setProvidersUserId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusErrorUserId, setStatusErrorUserId] = useState<string | null>(null);
  const [loadingProvider, setLoadingProvider] = useState<"google" | "apple" | null>(null);
  const appleAvailable = isAppleSignInEnvironmentSupported();
  const activeUserId = user?.id ?? null;
  const activeProviders = providersUserId === activeUserId ? providers : null;
  const activeStatusError = statusErrorUserId === activeUserId ? statusError : null;

  const refreshProviders = useCallback(async () => {
    if (!activeUserId) return;
    const result = await getLinkedAuthProviders(activeUserId);
    setProvidersUserId(activeUserId);
    setStatusErrorUserId(activeUserId);
    if (result.success) {
      setProviders(result.providers);
      setStatusError(null);
    } else {
      setProviders(null);
      setStatusError(toUserFacingMessage(result.error));
    }
  }, [activeUserId]);

  useEffect(() => {
    const timer = setTimeout(() => { void refreshProviders(); }, 0);
    return () => clearTimeout(timer);
  }, [refreshProviders]);

  const connectProvider = async (provider: "google" | "apple") => {
    if (!user?.id || loadingProvider) return;
    setLoadingProvider(provider);
    const result = provider === "google"
      ? await linkGoogleIdentity(user.id)
      : await linkAppleIdentity(user.id);
    setLoadingProvider(null);
    if (!result.success) {
      showError("Could not connect sign-in", result.error ?? "Try again.");
      return;
    }
    await refreshAuth();
    await refreshProviders();
    showSuccess(
      `${provider === "google" ? "Google" : "Apple"} connected`,
      "You can use this provider to sign in to this same CediWise account.",
    );
  };

  return (
    <View className="flex-1 bg-black">
      <View className="h-14 px-4 flex-row items-center border-b border-slate-800">
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back to profile"
          className="mr-3 min-h-11 min-w-11 items-center justify-center"
        >
          <ArrowLeft size={22} color="#F8FAFC" />
        </Pressable>
        <Text accessibilityRole="header" className="text-white text-lg font-semibold">Account security</Text>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
      >
        <Card tone="accent" padding="md" className="gap-3">
          <View className="flex-row items-center gap-2">
            <ShieldCheck color="#34D399" size={21} />
            <Text className="text-emerald-100 font-semibold">Add a recovery sign-in</Text>
          </View>
          <Text className="text-slate-200 text-sm leading-6">
            Connect a provider to this account. Your CediWise account and saved data stay under the same account; this does not merge accounts.
          </Text>
          {user?.phone ? (
            <Text className="text-slate-400 text-sm">Phone: {user.phone}</Text>
          ) : null}
        </Card>

        {activeStatusError ? (
          <Card tone="warning" padding="sm" className="gap-2">
            <Text className="text-amber-100 font-semibold">Connected methods unavailable</Text>
            <Text className="text-slate-300 text-sm">{activeStatusError}</Text>
            <Pressable onPress={() => { void refreshProviders(); }} accessibilityRole="button" hitSlop={12} className="self-start min-h-[44px] px-2 py-2">
              <Text className="text-emerald-300 font-semibold">Try again</Text>
            </Pressable>
          </Card>
        ) : null}

        <Card padding="md" className="gap-3">
          <Text className="text-white font-semibold">Google</Text>
          {activeProviders?.google ? (
            <View className="flex-row items-center gap-2" accessibilityRole="text">
              <CheckCircle2 size={18} color="#34D399" />
              <Text className="text-emerald-300">Connected to this account</Text>
            </View>
          ) : (
            <>
              <Text className="text-slate-400 text-sm leading-5">Available on supported iPhone and Android builds.</Text>
              <PrimaryButton
                loading={loadingProvider === "google"}
                disabled={!activeProviders || loadingProvider !== null}
                onPress={() => { void connectProvider("google"); }}
                accessibilityLabel="Connect Google to this CediWise account"
              >
                Connect Google
              </PrimaryButton>
            </>
          )}
        </Card>

        <Card padding="md" className="gap-3">
          <Text className="text-white font-semibold">Apple</Text>
          {activeProviders?.apple ? (
            <View className="flex-row items-center gap-2" accessibilityRole="text">
              <CheckCircle2 size={18} color="#34D399" />
              <Text className="text-emerald-300">Connected to this account</Text>
            </View>
          ) : (
            <>
              <Text className="text-slate-400 text-sm leading-5">Available in the iOS app on a supported physical iPhone or iPad.</Text>
              <PrimaryButton
                loading={loadingProvider === "apple"}
                disabled={!activeProviders || !appleAvailable || loadingProvider !== null}
                onPress={() => { void connectProvider("apple"); }}
                accessibilityLabel="Connect Apple to this CediWise account"
              >
                {appleAvailable ? "Connect Apple" : "Apple is not available here"}
              </PrimaryButton>
            </>
          )}
        </Card>

        <Text className="text-slate-500 text-xs leading-5">
          {Platform.OS === "ios"
            ? "If a provider is already connected to another CediWise account, sign in with that account or contact support. Accounts are not merged."
            : "Google is available on Android. Apple sign-in is not currently offered in the Android app. If you need account recovery, contact support."}
        </Text>
        <Pressable
          onPress={() => { void NativeLinking.openURL("mailto:joshua.ansah@cediwise.app?subject=CediWise%20account%20recovery").catch(() => undefined); }}
          accessibilityRole="link"
          accessibilityLabel="Email CediWise support about account recovery"
          className="self-start min-h-11 justify-center"
        >
          <Text className="text-emerald-300 font-semibold">Contact support: joshua.ansah@cediwise.app</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
