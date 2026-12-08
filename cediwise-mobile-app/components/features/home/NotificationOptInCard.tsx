import { Card } from "@/components/Card";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { Bell } from "lucide-react-native";
import { Text, View } from "react-native";

export function NotificationOptInCard({
  loading,
  onEnable,
  onDismiss,
}: {
  loading: boolean;
  onEnable: () => void;
  onDismiss: () => void;
}) {
  return (
    <Card className="gap-3">
      <View className="flex-row items-center gap-3">
        <Bell size={22} color="#6EE7B7" />
        <Text className="text-white text-base font-semibold">Optional: expense reminders</Text>
      </View>
      <Text className="text-slate-300 text-sm leading-5">
        Get a reminder to check your budget twice a week. You can change this any time in Profile.
      </Text>
      <PrimaryButton loading={loading} disabled={loading} onPress={onEnable}>
        Turn on reminders
      </PrimaryButton>
      <SecondaryButton disabled={loading} onPress={onDismiss}>
        Not now
      </SecondaryButton>
    </Card>
  );
}
