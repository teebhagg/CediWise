import { HStack, Host, Picker, Text as SwiftText } from "@expo/ui/swift-ui";
import { environment, frame, pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";
import { Modal, StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/Card";
import { Button } from "@/components/PlatformButton";
import { Pressable } from "@/components/PlatformPressable";
import { ALL_MONTHS, monthName, splitMonthKeys } from "@/utils/monthYear";

import type { MonthYearPickerModalProps } from "./MonthYearPickerModal";

/** iOS: system month and year wheels. */
export function MonthYearPickerModal({
  visible, months, value, onChange, onConfirm, onClear, onDismiss,
}: MonthYearPickerModalProps) {
  const { year, month, years, hasData } = splitMonthKeys(months, value);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.root}>
        <Pressable
          className="absolute inset-0 h-full w-full"
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Close month picker"
        />
        <Card padding="sm" className="bg-[#121621] gap-3" accessibilityViewIsModal>
          <Text style={styles.title}>Filter by month</Text>
          <Host style={styles.host} colorScheme="dark">
            <HStack modifiers={[environment("colorScheme", "dark")]}>
              <Picker
                label="Month"
                selection={month}
                onSelectionChange={(m: string) => onChange(`${year}-${m}`)}
                modifiers={[pickerStyle("wheel"), frame({ maxWidth: 200 })]}
              >
                {ALL_MONTHS.map((m) => (
                  <SwiftText key={m} modifiers={[tag(m)]}>{monthName(m)}</SwiftText>
                ))}
              </Picker>
              <Picker
                label="Year"
                selection={year}
                onSelectionChange={(y: string) => onChange(`${y}-${month}`)}
                modifiers={[pickerStyle("wheel"), frame({ maxWidth: 120 })]}
              >
                {years.map((y) => (
                  <SwiftText key={y} modifiers={[tag(y)]}>{y}</SwiftText>
                ))}
              </Picker>
            </HStack>
          </Host>
          {hasData ? null : <Text style={styles.empty}>No expenses in {monthName(month)} {year}.</Text>}
          <View style={styles.actions}>
            <Button variant="secondary" onPress={onClear} className="flex-1">All time</Button>
            <Button variant="primary" onPress={onConfirm} isDisabled={!hasData} className="flex-1">Done</Button>
          </View>
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "center", paddingHorizontal: 20, backgroundColor: "rgba(0,0,0,0.65)" },
  empty: { color: "#94A3B8", textAlign: "center" },
  title: { color: "#F8FAFC", fontSize: 18, fontWeight: "600" },
  host: { width: "100%", height: 216 },
  actions: { flexDirection: "row", gap: 12 },
});
