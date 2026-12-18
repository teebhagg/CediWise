import { Card } from "@/components/Card";
import { ButtonText } from "@/components/ButtonText";
import type { ModuleInfo } from "@/types/literacy";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import {
  BookOpen,
  Briefcase,
  ChevronRight,
  FileText,
  PiggyBank,
  Shield,
  Smartphone,
  TrendingUp,
  Wallet,
} from "lucide-react-native";
import React, { memo } from "react";
import { Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import Animated, { FadeInDown } from "react-native-reanimated";

const ICON_MAP = {
  wallet: Wallet,
  "piggy-bank": PiggyBank,
  smartphone: Smartphone,
  "book-open": BookOpen,
  shield: Shield,
  "file-text": FileText,
  "trending-up": TrendingUp,
  briefcase: Briefcase,
};

type ModuleCardProps = {
  module: ModuleInfo;
  completedCount: number;
  totalCount: number;
  progressAvailable: boolean;
  progressLabel: string;
  index: number;
};

function ModuleCardInner({
  module,
  completedCount,
  totalCount,
  progressAvailable,
  progressLabel,
  index,
}: ModuleCardProps) {
  const Icon = ICON_MAP[module.icon as keyof typeof ICON_MAP] ?? BookOpen;
  const progress = progressAvailable && totalCount > 0 ? completedCount / totalCount : 0;

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(`/literacy/${module.id}`);
  };

  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index * 30, 150)).duration(220)}>
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={`Open module: ${module.title}`}
        accessibilityHint="View lessons and progress for this topic"
        style={({ pressed }) => ({ opacity: pressed ? 0.95 : 1 })}
        className="active:opacity-95"
      >
        <Card className="flex-row items-center gap-4">
          <View className="w-12 h-12 rounded-full bg-emerald-500/20 items-center justify-center">
            <Icon size={24} color="#10b981" />
          </View>
          <View className="flex-1 min-w-0">
            <ButtonText className="text-white text-base" numberOfLines={2}>
              {module.title}
            </ButtonText>
            <Text
              className="text-muted-foreground text-sm mt-0.5"
              numberOfLines={2}
            >
              {module.description}
            </Text>
            {progressAvailable ? (
              <View className="flex-row items-center gap-2 mt-2">
                <View className="flex-1 h-1.5 rounded-full bg-slate-700 overflow-hidden">
                  <View
                    className="h-full bg-emerald-500 rounded-full"
                    style={{ width: `${progress * 100}%` }}
                  />
                </View>
                <Text className="text-muted-foreground text-xs">
                  {completedCount}/{totalCount}
                </Text>
              </View>
            ) : (
              <Text className="text-muted-foreground text-xs mt-2">
                {progressLabel}
              </Text>
            )}
          </View>
          <ChevronRight size={20} color="#94a3b8" />
        </Card>
      </Pressable>
    </Animated.View>
  );
}

export const ModuleCard = memo(ModuleCardInner);
