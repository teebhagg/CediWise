import { DropdownMenu, DropdownMenuItem, Host, OutlinedButton, Text as ComposeText } from "@expo/ui/jetpack-compose";
import { useState } from "react";
import { Modal, StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/Card";
import { Button } from "@/components/PlatformButton";
import { Pressable } from "@/components/PlatformPressable";
import { ALL_MONTHS, monthName, splitMonthKeys } from "@/utils/monthYear";

export type MonthYearPickerModalProps = {
  visible: boolean;
  /** Selectable months as YYYY-MM. */
  months: string[];
  value: string;
  onChange: (monthKey: string) => void;
  onConfirm: () => void;
  onClear: () => void;
  onDismiss: () => void;
};

function Dropdown({ label, options, onSelect }: {
  label: string;
  options: { value: string; label: string }[];
  onSelect: (value: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Host matchContents colorScheme="dark">
      <DropdownMenu expanded={expanded} onDismissRequest={() => setExpanded(false)}>
        <DropdownMenu.Trigger>
          <OutlinedButton onClick={() => setExpanded(true)}>
            <ComposeText>{`${label}  ▾`}</ComposeText>
          </OutlinedButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Items>
          {options.map((option) => (
            <DropdownMenuItem
              key={option.value}
              onClick={() => {
                setExpanded(false);
                onSelect(option.value);
              }}
            >
              <DropdownMenuItem.Text>
                <ComposeText>{option.label}</ComposeText>
              </DropdownMenuItem.Text>
            </DropdownMenuItem>
          ))}
        </DropdownMenu.Items>
      </DropdownMenu>
    </Host>
  );
}

/** Android: Material dropdown menus for month and year. */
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
        <Card padding="sm" className="bg-[#121621] gap-4" accessibilityViewIsModal>
          <Text style={styles.title}>Filter by month</Text>
          <View style={styles.row}>
            <Dropdown
              label={monthName(month)}
              options={ALL_MONTHS.map((m) => ({ value: m, label: monthName(m) }))}
              onSelect={(m) => onChange(`${year}-${m}`)}
            />
            <Dropdown
              label={year}
              options={years.map((y) => ({ value: y, label: y }))}
              onSelect={(y) => onChange(`${y}-${month}`)}
            />
          </View>
          {hasData ? null : <Text style={styles.empty}>No expenses in {monthName(month)} {year}.</Text>}
          <View style={styles.row}>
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
  row: { flexDirection: "row", gap: 12, justifyContent: "center" },
});
