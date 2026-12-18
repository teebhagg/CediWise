import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { Pressable } from "@/components/PlatformPressable";
import * as Haptics from "expo-haptics";
import { Copy, Pencil, Share2 } from "lucide-react-native";
import { StyleSheet, Text, View } from "react-native";

type ChatMessageActionSheetProps = {
  /** The message being acted on; null while closed. */
  message: { text: string; isUser: boolean } | null;
  onClose: () => void;
  onCopy: () => void;
  onShare: () => void;
  onEdit: () => void;
};

/** Press-and-hold menu for a chat message: a preview of the text plus large, labelled actions. */
export function ChatMessageActionSheet({ message, onClose, onCopy, onShare, onEdit }: ChatMessageActionSheetProps) {
  const run = (action: () => void) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    onClose();
    action();
  };

  const actions = [
    { key: "copy", label: "Copy text", icon: Copy, onPress: () => run(onCopy) },
    { key: "share", label: "Share", icon: Share2, onPress: () => run(onShare) },
    ...(message?.isUser ? [{ key: "edit", label: "Edit and resend", icon: Pencil, onPress: () => run(onEdit) }] : []),
  ];

  return (
    <CustomBottomSheet
      title="Message"
      isOpen={message !== null}
      onOpenChange={(open) => { if (!open) onClose(); }}
      initialDetent="medium"
      scrollable={false}
    >
      <View style={styles.wrap}>
        {message ? (
          <View style={styles.preview}>
            <Text style={styles.previewText} numberOfLines={4}>{message.text}</Text>
          </View>
        ) : null}
        <View style={styles.group}>
          {actions.map((action, index) => {
            const Icon = action.icon;
            return (
              <Pressable
                key={action.key}
                onPress={action.onPress}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                style={({ pressed }) => [styles.row, index > 0 && styles.rowDivider, pressed && styles.rowPressed]}
              >
                <View style={styles.iconWrap}>
                  <Icon size={18} color="#A7F3D0" />
                </View>
                <Text style={styles.rowLabel}>{action.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </CustomBottomSheet>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14, paddingBottom: 8 },
  preview: {
    backgroundColor: "rgba(16,185,129,0.08)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)",
    padding: 14,
  },
  previewText: { color: "#E2E8F0", fontSize: 14, lineHeight: 20 },
  group: {
    backgroundColor: "rgba(255,255,255,0.04)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 15 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.08)" },
  rowPressed: { backgroundColor: "rgba(255,255,255,0.06)" },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(16,185,129,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  rowLabel: { color: "#F8FAFC", fontSize: 16, fontWeight: "500" },
});
