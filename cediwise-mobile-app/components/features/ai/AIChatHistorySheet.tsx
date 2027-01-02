import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Check, Clock } from "lucide-react-native";
import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { Pressable } from "@/components/PlatformPressable";
import { fetchChatSessions, type AIChatSession } from "@/hooks/aiChatTransport";
import { reportError } from "@/utils/telemetry";
import { Kwadwo } from "@/components/mascot/Kwadwo";

export interface AIChatHistorySheetProps {
  userId: string | null | undefined;
  currentSessionId: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectSession: (sessionId: string) => void;
  /** Keeps only the sessions that belong to this chat (budget or SME). */
  include?: (sessionId: string) => boolean;
}

function formatDate(date: Date) {
  try {
    return date.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return date.toDateString();
  }
}

/** Saved chats in a bottom sheet, on both platforms. Loads each time it opens. */
export function AIChatHistorySheet({
  userId,
  currentSessionId,
  isOpen,
  onOpenChange,
  onSelectSession,
  include,
}: AIChatHistorySheetProps) {
  const [allSessions, setSessions] = useState<AIChatSession[]>([]);
  const [loading, setLoading] = useState(false);
  const sessions = include ? allSessions.filter((s) => include(s.id)) : allSessions;

  useEffect(() => {
    if (!isOpen || !userId) return;
    let cancelled = false;
    setLoading(true);
    fetchChatSessions(userId)
      .then((data) => {
        if (!cancelled) setSessions(data);
      })
      .catch((e) => {
        if (cancelled) return;
        reportError(e, { feature: "ai-chat", operation: "fetchChatSessions", extra: { userId } });
        setSessions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, userId]);

  return (
    <CustomBottomSheet
      title="Chat history"
      description="Pick up a saved conversation."
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      initialDetent="large">
      {loading ? (
        <View className="py-14 items-center">
          <ActivityIndicator color="#10b981" />
        </View>
      ) : sessions.length === 0 ? (
        <View className="py-14 items-center gap-2">
          <Kwadwo mood="resting" size={112} />
          <Text className="text-slate-400 text-sm">No saved chats yet</Text>
        </View>
      ) : (
        <View className="gap-2.5 pb-6">
          {sessions.map((session) => {
            const isActive = session.id === currentSessionId;
            return (
              <Pressable
                key={session.id}
                accessibilityRole="button"
                accessibilityLabel={`Open chat ${session.title}`}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  onOpenChange(false);
                  onSelectSession(session.id);
                }}
                className={`flex-row items-center gap-3 rounded-2xl border px-4 py-3.5 ${
                  isActive ? "bg-emerald-500/10 border-emerald-500/30" : "bg-slate-900/70 border-slate-800"
                }`}>
                <View
                  className={`w-10 h-10 rounded-full items-center justify-center ${
                    isActive ? "bg-emerald-500/20" : "bg-slate-800"
                  }`}>
                  <Clock size={17} color={isActive ? "#10b981" : "#94a3b8"} />
                </View>
                <View className="flex-1">
                  <Text numberOfLines={1} className="text-[15px] font-semibold text-slate-100">
                    {session.title}
                  </Text>
                  <Text className="text-slate-500 text-xs mt-0.5">{formatDate(session.startedAt)}</Text>
                </View>
                {isActive ? <Check size={18} color="#10b981" /> : null}
              </Pressable>
            );
          })}
        </View>
      )}
    </CustomBottomSheet>
  );
}
