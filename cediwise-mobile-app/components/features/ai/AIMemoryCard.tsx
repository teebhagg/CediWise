import { AppDialog } from "@/components/AppDialog";
import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { useAppToast } from "@/hooks/useAppToast";
import { type AIMemoryItem, readAIMemoryItems } from "@/utils/aiMemory";
import { supabase } from "@/utils/supabase";
import { Trash2 } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

/** Explains what the AI remembers and lets the user remove one thing or everything. */
export function AIMemoryCard({ userId }: { userId: string }) {
  const { showError, showSuccess } = useAppToast();
  const [items, setItems] = useState<AIMemoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** The item being confirmed, or "all". */
  const [target, setTarget] = useState<AIMemoryItem | "all" | null>(null);
  const [removing, setRemoving] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    setFailed(false);
    const { data, error } = await supabase
      .from("ai_user_context")
      .select("key_facts, preferences, session_summaries")
      .eq("user_id", userId)
      .eq("context_type", "general")
      .maybeSingle();
    if (error) setFailed(true);
    else setItems(readAIMemoryItems(data));
  }, [userId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const remove = async () => {
    if (!supabase || !target) return;
    setRemoving(true);
    const { error } = await supabase.rpc("forget_ai_memory", { p_value: target === "all" ? null : target.value });
    setRemoving(false);
    if (error) {
      showError("Nothing was removed", "Check your connection and try again.");
      return;
    }
    setItems((current) => target === "all" ? [] : (current ?? []).filter((item) => item.value !== target.value));
    setTarget(null);
    showSuccess(target === "all" ? "Memory cleared" : "Removed from memory");
  };

  const sections = [
    { title: "Things you told it", rows: items?.filter((item) => item.kind === "told") ?? [] },
    { title: "Notes from recent chats", rows: items?.filter((item) => item.kind === "chat") ?? [] },
  ];

  return (
    <Card padding="md" className="gap-3">
      <Text accessibilityRole="header" className="text-white text-base font-semibold">Memory</Text>
      <Text className="text-slate-300 text-sm leading-6">
        When you tell the AI something about yourself, like &quot;I support my mother&quot;, it remembers it so its answers fit your life. It also uses your profile, such as your goal and payday.
      </Text>
      <Text className="text-slate-300 text-sm leading-6">
        What you tell it stays until you remove it here. Chat notes are deleted after 90 days.
      </Text>

      {failed ? (
        <Pressable onPress={() => { void load(); }} accessibilityRole="button" className="self-start min-h-[44px] justify-center">
          <Text className="text-emerald-300 text-sm font-semibold">Couldn&apos;t load memory. Try again</Text>
        </Pressable>
      ) : items === null ? (
        <ActivityIndicator color="#34D399" />
      ) : items.length === 0 ? (
        <Text className="text-slate-400 text-sm">It hasn&apos;t remembered anything yet.</Text>
      ) : (
        <>
          {sections.map(({ title, rows }) => rows.length > 0 ? (
            <View key={title} className="gap-1">
              <Text className="text-slate-400 text-xs font-semibold">{title}</Text>
              {rows.map((item) => (
                <View key={`${item.kind}-${item.value}`} className="flex-row items-center gap-2">
                  <Text className="flex-1 text-white text-sm leading-5">{item.label}</Text>
                  <Pressable
                    onPress={() => setTarget(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove: ${item.label}`}
                    className="w-11 h-11 items-center justify-center">
                    <Trash2 color="#94A3B8" size={18} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null)}
          <Pressable onPress={() => setTarget("all")} accessibilityRole="button" className="self-start min-h-[44px] justify-center">
            <Text className="text-red-400 text-sm font-semibold">Clear all memory</Text>
          </Pressable>
        </>
      )}

      <AppDialog
        visible={target !== null}
        onOpenChange={(open) => { if (!open && !removing) setTarget(null); }}
        title={target === "all" ? "Clear all memory?" : "Remove this?"}
        description={target === "all"
          ? "The AI will forget everything it remembers about you. Your budget and chats stay. This can't be undone."
          : `The AI will forget "${target ? target.label : ""}". Your chats stay. This can't be undone.`}
        primaryLabel={target === "all" ? "Clear memory" : "Remove"}
        primaryButtonClassName="bg-red-500"
        primaryLabelClassName="text-white"
        onPrimary={remove}
        secondaryLabel="Keep"
        onSecondary={() => setTarget(null)}
        loading={removing}
      />
    </Card>
  );
}
