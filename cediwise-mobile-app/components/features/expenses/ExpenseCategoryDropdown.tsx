import { Picker } from "@expo/ui/community/picker";
import { StyleSheet, View } from "react-native";

export type ExpenseCategoryOption = {
  id: string;
  label: string;
};

export type ExpenseCategoryDropdownProps = {
  accessibilityLabel: string;
  value: string | null;
  placeholder: string;
  options: ExpenseCategoryOption[];
  onSelect: (id: string) => void;
};

/** Android uses Expo UI's native Material dropdown. iOS resolves the SwiftUI menu variant. */
export function ExpenseCategoryDropdown({
  accessibilityLabel,
  value,
  placeholder,
  options,
  onSelect,
}: ExpenseCategoryDropdownProps) {
  return (
    <View style={styles.container} accessibilityLabel={accessibilityLabel}>
      <Picker selectedValue={value ?? ""} onValueChange={(next) => next && onSelect(next)}>
        <Picker.Item label={placeholder} value="" enabled={false} />
        {options.map((option) => (
          <Picker.Item key={option.id} label={option.label} value={option.id} />
        ))}
      </Picker>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    minHeight: 48,
    justifyContent: "center",
  },
});
