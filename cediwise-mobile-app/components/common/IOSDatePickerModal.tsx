import { DatePicker, Host } from "@expo/ui/swift-ui";
import { datePickerStyle, environment, tint } from "@expo/ui/swift-ui/modifiers";
import React from "react";
import { Modal, StyleSheet, View } from "react-native";

import { Card } from "@/components/Card";
import { Button } from "@/components/PlatformButton";
import { Pressable } from "@/components/PlatformPressable";
import { DESIGN_TOKENS } from "@/constants/designTokens";

type Props = {
  visible: boolean;
  value: Date;
  minimumDate?: Date;
  maximumDate?: Date;
  onChange: (date: Date) => void;
  onConfirm: () => void;
  onDismiss: () => void;
  /** Left-hand action, e.g. clearing a filter. */
  secondaryLabel: string;
  onSecondary: () => void;
};

/** iOS: the system graphical date picker, shown directly in a centred modal. */
export function IOSDatePickerModal({
  visible,
  value,
  minimumDate,
  maximumDate,
  onChange,
  onConfirm,
  onDismiss,
  secondaryLabel,
  onSecondary,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.root}>
        <Pressable
          className="absolute inset-0 h-full w-full"
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Close date picker"
        />
        <Card padding="sm" className="bg-[#121621] gap-3" accessibilityViewIsModal>
          <Host matchContents={{ vertical: true }} style={styles.host}>
            <DatePicker
              selection={value}
              range={{ start: minimumDate, end: maximumDate }}
              displayedComponents={["date"]}
              onDateChange={onChange}
              modifiers={[
                datePickerStyle("graphical"),
                tint(DESIGN_TOKENS.colors.headerAccent),
                environment("colorScheme", "dark"),
              ]}
            />
          </Host>
          <View style={styles.actions}>
            <Button variant="secondary" onPress={onSecondary} className="flex-1">
              {secondaryLabel}
            </Button>
            <Button variant="primary" onPress={onConfirm} className="flex-1">
              Done
            </Button>
          </View>
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  host: { width: "100%" },
  actions: { flexDirection: "row", gap: 12 },
});
