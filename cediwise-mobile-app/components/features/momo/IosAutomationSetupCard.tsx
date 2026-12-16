import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";
import { useState } from "react";
import { Linking, Text, View } from "react-native";

import { Card } from "@/components/Card";
import { Choices } from "@/components/features/momo/IosShortcutImportCard";
import { Pressable } from "@/components/PlatformPressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useAppToast } from "@/hooks/useAppToast";
import { IOS_MOMO_NETWORKS } from "@/services/iosMomoHistoryHandoff";

function appScheme(): string {
  const scheme = Constants.expoConfig?.scheme;
  if (typeof scheme === "string") return scheme;
  return (Array.isArray(scheme) && scheme[0]) || Constants.expoConfig?.ios?.bundleIdentifier || "com.cediwise.app";
}

/** The one-time Message automation that sends each new MoMo text to CediWise. */
export function IosAutomationSetupCard({ enabled, onTurnOn }: { enabled: boolean; onTurnOn: () => void }) {
  const { showInfo } = useAppToast();
  const [networkId, setNetworkId] = useState<string>("mtn_momo");
  const [copiedUrl, setCopiedUrl] = useState("");
  const network = IOS_MOMO_NETWORKS.find((item) => item.id === networkId) ?? IOS_MOMO_NETWORKS[0];
  const url = `${appScheme()}://profile/import-sms?momoSender=${encodeURIComponent(network.sender)}&momoMessage=`;

  return (
    <Card className="mb-5 gap-3">
      <Text accessibilityRole="header" className="text-lg font-semibold text-white">Add new payments automatically</Text>
      {enabled ? (
        <>
          <Choices
            title="Your network"
            options={IOS_MOMO_NETWORKS.map((item) => ({ value: item.id as string, label: item.label }))}
            value={network.id}
            onChange={setNetworkId}
          />
          <Text className="text-sm leading-5 text-slate-300">1. In Shortcuts, tap Automation, then + and choose Message.</Text>
          <Text className="text-sm leading-5 text-slate-300">2. Set Sender to {network.sender} and pick Run Immediately.</Text>
          <Text className="text-sm leading-5 text-slate-300">3. Add URL Encode (the message), then Open URLs. Paste this link and add the encoded text after it:</Text>
          <View className="flex-row items-center gap-2 rounded-xl bg-black/50 pl-3">
            <Text selectable className="min-w-0 flex-1 py-2 text-xs leading-5 text-slate-200">{url}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Copy the CediWise link"
              onPress={() => {
                void Clipboard.setStringAsync(url)
                  .then(() => setCopiedUrl(url))
                  .catch(() => showInfo("Could not copy", "Press and hold the link to copy it."));
              }}
              className="min-h-[44px] min-w-[68px] items-center justify-center px-3"
            >
              <Text className="text-sm font-semibold text-emerald-300">{copiedUrl === url ? "Copied" : "Copy"}</Text>
            </Pressable>
          </View>
          <SecondaryButton
            onPress={() => {
              void Linking.openURL("shortcuts://").catch(() =>
                showInfo("Shortcuts is unavailable", "Open the Shortcuts app on this iPhone."));
            }}
          >
            Open Shortcuts
          </SecondaryButton>
        </>
      ) : (
        <>
          <Text className="text-base leading-6 text-slate-300">Turn on automatic import first. It takes one tap.</Text>
          <PrimaryButton onPress={onTurnOn}>Turn on in Profile</PrimaryButton>
        </>
      )}
    </Card>
  );
}
