import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { Sparkles, X } from "lucide-react-native";
import { Text, View } from "react-native";

export function WhatsNewGuideCard({
  title,
  body,
  canSnooze,
  onOpen,
  onLater,
  onDismiss,
}: {
  title: string;
  body: string;
  /** Once false, "Later" gives way to "Dismiss". */
  canSnooze: boolean;
  onOpen: () => void;
  onLater: () => void;
  onDismiss: () => void;
}) {
  return (
    <Card className="gap-3 border-emerald-500/20">
      <View className="flex-row items-start gap-3">
        <View className="mt-0.5 h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-400/15">
          <Sparkles size={19} color="#34D399" />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-[11px] font-semibold uppercase tracking-[1.2px] text-emerald-300">
            What’s new
          </Text>
          <Text className="mt-1 text-base font-semibold text-white">{title}</Text>
          <Text className="mt-1 text-sm leading-5 text-slate-300">{body}</Text>
        </View>
        {canSnooze ? (
          <Pressable
            onPress={onDismiss}
            hitSlop={8}
            className="h-9 w-9 shrink-0 items-center justify-center rounded-full"
            accessibilityRole="button"
            accessibilityLabel={`Dismiss ${title}`}
          >
            <X size={18} color="#94A3B8" />
          </Pressable>
        ) : null}
      </View>
      <View className="flex-row gap-3">
        <View className="min-w-0 flex-1">
          <PrimaryButton onPress={onOpen} accessibilityLabel={`See how: ${title}`}>
            See how
          </PrimaryButton>
        </View>
        <View className="min-w-0 flex-1">
          <SecondaryButton
            onPress={canSnooze ? onLater : onDismiss}
            accessibilityLabel={
              canSnooze ? `Remind me later: ${title}` : `Dismiss ${title}`
            }
          >
            {canSnooze ? "Later" : "Dismiss"}
          </SecondaryButton>
        </View>
      </View>
    </Card>
  );
}
