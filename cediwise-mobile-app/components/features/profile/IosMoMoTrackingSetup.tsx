import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { ClipboardPaste, Smartphone } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Switch, Text, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";

import { AppDialog } from "@/components/AppDialog";
import { Card } from "@/components/Card";
import { useAppToast } from "@/hooks/useAppToast";
import { useSmsImport } from "@/hooks/useSmsImport";
import { SecondaryButton } from "@/components/SecondaryButton";
import { IOS_MOMO_SHORTCUT_LINK } from "@/services/iosMomoHistoryHandoff";
import { isMoMoSmsLiveImportEnabled } from "@/utils/featureFlags";
import { ListGroup } from "heroui-native";

type IosMoMoTrackingSetupProps = {
  userId: string | undefined;
};

function IconPrefix({
  icon: Icon,
  color,
}: {
  icon: React.ComponentType<{ color: string; size: number }>;
  color: string;
}) {
  return (
    <View
      className="h-10 w-10 items-center justify-center rounded-xl"
      style={{ backgroundColor: `${color}20` }}
    >
      <Icon color={color} size={20} />
    </View>
  );
}

export function IosMoMoTrackingSetup({ userId }: IosMoMoTrackingSetupProps) {
  const router = useRouter();
  const { showError, showInfo, showSuccess } = useAppToast();
  const sms = useSmsImport({ userId });
  const [liveImportAvailable, setLiveImportAvailable] = useState(false);
  const [showConsent, setShowConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const enabled = sms.optedIn && sms.liveListenerEnabled;
  const hydrateUserTracking = sms.hydrateUserTracking;
  const enableIosShortcutTracking = sms.enableIosShortcutTracking;
  const disableTracking = sms.disableTracking;

  useEffect(() => {
    if (!userId) {
      setLiveImportAvailable(false);
      return;
    }
    void hydrateUserTracking();
    let active = true;
    void isMoMoSmsLiveImportEnabled(userId).then((available) => {
      if (active) setLiveImportAvailable(available);
    });
    return () => {
      active = false;
    };
  }, [hydrateUserTracking, userId]);

  const handleToggle = async (nextEnabled: boolean) => {
    if (!userId || saving) return;
    if (nextEnabled) {
      setShowConsent(true);
      return;
    }
    setSaving(true);
    try {
      await disableTracking();
      showSuccess("MoMo tracking is off", "CediWise will ignore messages sent by your Shortcuts automation.");
    } catch (error) {
      showError("Could not update tracking", error instanceof Error ? error.message : "Try again.");
    } finally {
      setSaving(false);
    }
  };

  const confirmEnable = async () => {
    if (!userId || saving) return;
    setSaving(true);
    try {
      const enabledNow = await enableIosShortcutTracking();
      setShowConsent(false);
      if (!enabledNow) {
        showInfo("Automatic import unavailable", "Automatic MoMo import is not enabled in this release.");
        return;
      }
      showSuccess("Shortcuts import enabled", "Create a Message automation below to pass new payment alerts to CediWise.");
    } catch (error) {
      showError("Could not enable tracking", error instanceof Error ? error.message : "Try again.");
    } finally {
      setSaving(false);
    }
  };

  // Without a ready-made Shortcut or automatic import there is only pasting.
  const showShortcuts = !!IOS_MOMO_SHORTCUT_LINK || liveImportAvailable || enabled;

  return (
    <View>
      <Text className="mb-2.5 ml-1 text-xs uppercase tracking-wider text-slate-400">
        MoMo expense import
      </Text>

      {showShortcuts ? (
        <Card className="mb-3">
          <View className="flex-row items-start gap-3">
            <IconPrefix icon={Smartphone} color="#60A5FA" />
            <View className="flex-1">
              <Text className="text-base font-semibold text-white">Import with Apple Shortcuts</Text>
              <Text className="mt-1 text-sm leading-5 text-slate-400">
                iPhone does not let CediWise scan your Messages inbox. Set up Shortcuts once and each new MoMo message is sent to CediWise.
              </Text>
            </View>
          </View>
        </Card>
      ) : null}

      <ListGroup
        variant="tertiary"
        className="overflow-hidden rounded-xl bg-[rgba(18,22,33,0.9)]"
      >
      {showShortcuts ? (
          <ListGroup.Item>
            <ListGroup.ItemPrefix>
              <IconPrefix icon={Smartphone} color={enabled ? "#34D399" : "#64748B"} />
            </ListGroup.ItemPrefix>
            <ListGroup.ItemContent>
              <ListGroup.ItemTitle>Automatic MoMo import</ListGroup.ItemTitle>
              <ListGroup.ItemDescription>
                {liveImportAvailable
                  ? enabled
                    ? "On. Tap Finish setup below"
                    : "Add new MoMo payments as they arrive"
                  : "Automatic import is unavailable in this release"}
              </ListGroup.ItemDescription>
            </ListGroup.ItemContent>
            <ListGroup.ItemSuffix>
              <Switch
                value={enabled}
                disabled={(!liveImportAvailable && !enabled) || !userId || saving}
                onValueChange={(value) => void handleToggle(value)}
                trackColor={{ false: "#334155", true: "#22C55E" }}
                thumbColor="#fff"
                accessibilityLabel="Automatic MoMo import with Shortcuts"
              />
            </ListGroup.ItemSuffix>
          </ListGroup.Item>
      ) : null}

        {enabled ? (
          <View className="border-t border-slate-700/70 p-4">
            <SecondaryButton onPress={() => router.push("/profile/import-sms" as never)}>
              Finish setup
            </SecondaryButton>
          </View>
        ) : null}

        <ListGroup.Item
          onPress={() => {
            void Haptics.selectionAsync().catch(() => {});
            router.push("/profile/import-sms" as never);
          }}
        >
          <ListGroup.ItemPrefix>
            <IconPrefix icon={ClipboardPaste} color="#60A5FA" />
          </ListGroup.ItemPrefix>
          <ListGroup.ItemContent>
            <ListGroup.ItemTitle>Import or paste messages</ListGroup.ItemTitle>
            <ListGroup.ItemDescription>
              {showShortcuts ? "Review recent messages from Shortcuts, or paste one payment text" : "Paste one payment text"}
            </ListGroup.ItemDescription>
          </ListGroup.ItemContent>
          <ListGroup.ItemSuffix />
        </ListGroup.Item>
      </ListGroup>

      <AppDialog
        visible={showConsent}
        onOpenChange={setShowConsent}
        icon={<Smartphone size={22} color="#34D399" />}
        title="Enable Shortcuts import?"
        primaryLabel={saving ? "Enabling…" : "Enable import"}
        onPrimary={() => void confirmEnable()}
        secondaryLabel="Not now"
        onSecondary={() => setShowConsent(false)}
        loading={saving}
      >
        <Text className="text-sm leading-6 text-slate-300">
          Your Shortcuts automation will pass selected message text and sender details to CediWise. Matching transaction details and message text may be sent to CediWise&apos;s import service and processed or stored by Supabase. Import logs that include message text are kept for up to 180 days. Turn this off here and remove the automation in Shortcuts to stop future imports.
        </Text>
      </AppDialog>
    </View>
  );
}
