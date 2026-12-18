import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";

import { Card } from "@/components/Card";
import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useAppToast } from "@/hooks/useAppToast";
import { historyShortcutRunUrl, IOS_MOMO_NETWORKS, IOS_MOMO_SHORTCUT_LINK } from "@/services/iosMomoHistoryHandoff";

const CHOICE_KEY = "@cediwise_momo_shortcut_choice";
const DAYS = [2, 7, 30] as const;

export function Choices<T extends string | number>({ title, options, value, onChange }: {
  title: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View className="gap-2">
      <Text className="text-sm font-medium text-slate-300">{title}</Text>
      <View className="flex-row gap-2">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`${title} ${option.label}`}
              onPress={() => onChange(option.value)}
              className={`min-h-12 flex-1 items-center justify-center rounded-xl border ${selected ? "border-emerald-400 bg-emerald-500/15" : "border-slate-700 bg-slate-900"}`}
            >
              <Text className={selected ? "font-semibold text-emerald-300" : "font-medium text-slate-300"}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function IosShortcutImportCard() {
  const { showInfo } = useAppToast();
  const [choice, setChoice] = useState<{ network: string; days: number }>({ network: "mtn_momo", days: 7 });

  useEffect(() => {
    void AsyncStorage.getItem(CHOICE_KEY)
      .then((raw) => { if (raw) setChoice(JSON.parse(raw)); })
      .catch(() => undefined);
  }, []);

  const change = (next: { network: string; days: number }) => {
    setChoice(next);
    void AsyncStorage.setItem(CHOICE_KEY, JSON.stringify(next)).catch(() => undefined);
  };
  const open = (url: string) => {
    void Linking.openURL(url).catch(() =>
      showInfo("Could not open Shortcuts", "Install Apple's Shortcuts app, then try again."));
  };
  const network = IOS_MOMO_NETWORKS.find((item) => item.id === choice.network) ?? IOS_MOMO_NETWORKS[0];

  return (
    <Card className="mb-5 gap-4">
      <Text accessibilityRole="header" className="text-lg font-semibold text-white">Get your MoMo payments</Text>
      <Choices
        title="Your network"
        options={IOS_MOMO_NETWORKS.map((item) => ({ value: item.id as string, label: item.label }))}
        value={network.id}
        onChange={(id) => change({ ...choice, network: id })}
      />
      <Choices
        title="How far back"
        options={DAYS.map((days) => ({ value: days as number, label: `${days} days` }))}
        value={choice.days}
        onChange={(days) => change({ ...choice, days })}
      />
      <PrimaryButton onPress={() => open(historyShortcutRunUrl(network.sender, choice.days))}>
        Get my payments
      </PrimaryButton>
      <Text className="text-center text-sm text-slate-400">You check each one before it is saved.</Text>
      <Pressable accessibilityRole="link" onPress={() => open(IOS_MOMO_SHORTCUT_LINK)} className="min-h-[44px] items-center justify-center">
        <Text className="font-semibold text-emerald-300">First time? Add the CediWise Shortcut</Text>
      </Pressable>
    </Card>
  );
}
