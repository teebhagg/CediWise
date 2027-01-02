import type { AIActionMessage, AIActionPlan } from "@/utils/aiActions";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { Card } from "@/components/Card";

const MAX_LINES = 12;

const DONE = {
  applied: { label: "Applied", icon: "checkmark-circle", color: "#10b981", text: "text-emerald-400" },
  skipped: { label: "Skipped", icon: "close-circle", color: "#94a3b8", text: "text-slate-400" },
  undone: { label: "Undone", icon: "arrow-undo-circle", color: "#94a3b8", text: "text-slate-400" },
} as const;

export interface AIActionCardProps {
  message: AIActionMessage;
  plan: AIActionPlan | { error: string };
  /** True while this chat still knows how to reverse the change. */
  canUndo: boolean;
  onConfirm: () => Promise<void>;
  onCancel: () => Promise<void>;
  onUndo: () => Promise<void>;
}

export function AIActionCard({ message, plan, canUndo, onConfirm, onCancel, onUndo }: AIActionCardProps) {
  const [busy, setBusy] = useState(false);
  const press = (action: () => Promise<void>) => () => {
    if (busy) return;
    setBusy(true);
    void action().finally(() => setBusy(false));
  };

  // A finished card keeps its original wording; the live plan would compare against changed data.
  const done = message.status && message.status !== "applying" ? DONE[message.status] : null;
  if (done) {
    return (
      <Card padding="sm" className="mt-2 flex-row items-center justify-between gap-3">
        <View className="flex-row items-center gap-1.5 min-h-[44px]">
          <Ionicons name={done.icon} size={16} color={done.color} />
          <Text className={`${done.text} text-sm font-semibold`}>{done.label}</Text>
        </View>
        {message.status === "applied" && canUndo ? (
          <Pressable
            disabled={busy}
            onPress={press(onUndo)}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy, busy }}
            className="min-h-[44px] px-4 justify-center rounded-lg bg-white/10">
            {busy ? <ActivityIndicator color="#e2e8f0" size="small" /> : <Text className="text-white text-sm font-medium">Undo</Text>}
          </Pressable>
        ) : null}
      </Card>
    );
  }

  if ("error" in plan) {
    return (
      <Card tone="warning" padding="sm" className="mt-2">
        <Text className="text-amber-100 text-sm leading-5">{plan.error}</Text>
      </Card>
    );
  }

  return (
    <Card tone="accent" padding="sm" className="mt-2 gap-3">
      <Text className="text-white text-base font-semibold">{plan.title}</Text>
      <View className="gap-1.5">
        {/* The last line is the total, so it stays visible when a long list is cut. */}
        {(plan.lines.length > MAX_LINES
          ? [...plan.lines.slice(0, MAX_LINES - 2), `And ${plan.lines.length - MAX_LINES + 1} more`, plan.lines[plan.lines.length - 1]]
          : plan.lines
        ).map((line, index) => (
          <Text key={`${index}-${line}`} className="text-white/85 text-sm leading-5">{line}</Text>
        ))}
      </View>
      <View className="flex-row gap-2 justify-end flex-wrap">
        <Pressable
          disabled={busy}
          onPress={press(onCancel)}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          className={`min-h-[44px] px-4 justify-center rounded-lg bg-white/10 ${busy ? "opacity-40" : ""}`}>
          <Text className="text-white text-sm font-medium">No thanks</Text>
        </Pressable>
        <Pressable
          disabled={busy}
          onPress={press(onConfirm)}
          accessibilityRole="button"
          accessibilityLabel={plan.confirmLabel}
          accessibilityState={{ disabled: busy, busy }}
          className="min-h-[44px] px-4 justify-center rounded-lg bg-emerald-500">
          {busy ? <ActivityIndicator color="#020617" size="small" /> : <Text className="text-black text-sm font-bold">{plan.confirmLabel}</Text>}
        </Pressable>
      </View>
    </Card>
  );
}
