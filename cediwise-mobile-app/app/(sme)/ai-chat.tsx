import { AIUnifiedChatPanel } from "@/components/features/ai/AIUnifiedChatPanel";
import { useTierContext } from "@/contexts/TierContext";
import { useAuth } from "@/hooks/useAuth";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, Text, View } from "react-native";

const noop = async () => undefined;

/**
 * Business chat on the SME plan. It answers from the business ledger only, so the
 * budget-only actions are stubbed out here and never write budget data.
 * `initialMessage` (set by the transactions AI actions) is sent once in a fresh chat.
 */
export default function SmeAIChatScreen() {
  const router = useRouter();
  const { initialMessage } = useLocalSearchParams<{ initialMessage?: string }>();
  const { user } = useAuth();
  const { canAccessSME } = useTierContext();
  const allowed = !!user && canAccessSME;

  useEffect(() => {
    if (!allowed) router.back();
  }, [allowed, router]);

  if (!allowed || !user) {
    return (
      <View className="flex-1 bg-[#020617] items-center justify-center">
        <ActivityIndicator color="#10b981" />
        <Text className="text-white/60 text-xs mt-2">Leaving…</Text>
      </View>
    );
  }

  return (
    <AIUnifiedChatPanel
      userId={user.id}
      timezone={Intl.DateTimeFormat().resolvedOptions().timeZone}
      categories={[]}
      activeCycleId={null}
      contextType="sme"
      initialMessage={typeof initialMessage === "string" && initialMessage.trim() ? initialMessage : undefined}
      addTransaction={noop}
      updateCategoryLimit={noop}
      addCategory={noop}
      updateCycleAllocation={noop}
      onClose={() => router.back()}
    />
  );
}
