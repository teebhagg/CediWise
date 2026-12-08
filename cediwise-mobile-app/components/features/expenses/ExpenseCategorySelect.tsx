import { Check, ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { CategoryIcon } from "@/components/CategoryIcon";
import { Pressable } from "@/components/PlatformPressable";

import {
  describeRemaining,
  describeSelection,
  groupCategoryChoices,
  type ExpenseCategorySelectProps,
} from "./ExpenseCategorySelect.shared";

/** Android and fallback dropdown. iOS resolves the native menu variant. */
export function ExpenseCategorySelect({ choices, value, onSelect }: ExpenseCategorySelectProps) {
  const [open, setOpen] = useState(false);
  const selected = choices.find((choice) => choice.id === value);

  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        style={styles.field}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={selected ? `Category, ${selected.name}` : "Choose a category"}
      >
        {selected ? <CategoryIcon icon={selected.icon} size={32} color="#34D399" /> : null}
        <View style={styles.fieldText}>
          <Text style={selected ? styles.name : styles.placeholder} numberOfLines={1}>
            {selected?.name ?? "Choose a category"}
          </Text>
          {selected ? <Text style={styles.detail}>{describeSelection(selected)}</Text> : null}
        </View>
        <ChevronDown size={18} color="#94a3b8" />
      </Pressable>
      {open
        ? groupCategoryChoices(choices).map((group) => (
            <View key={group.title}>
              <Text style={styles.heading}>{group.title}</Text>
              {group.choices.map((choice) => (
                <Pressable
                  key={choice.id}
                  onPress={() => {
                    onSelect(choice.id);
                    setOpen(false);
                  }}
                  style={styles.option}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: choice.id === value }}
                >
                  <CategoryIcon icon={choice.icon} size={28} color="#e2e8f0" />
                  <View style={styles.fieldText}>
                    <Text style={styles.name} numberOfLines={1}>
                      {choice.name}
                    </Text>
                    <Text style={styles.detail}>{describeRemaining(choice.remaining)}</Text>
                  </View>
                  {choice.id === value ? <Check size={18} color="#34D399" /> : null}
                </Pressable>
              ))}
            </View>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 4 },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: "#1E222E",
  },
  fieldText: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontFamily: "Figtree-Medium", color: "#f1f5f9" },
  placeholder: { fontSize: 16, fontFamily: "Figtree-Medium", color: "#94a3b8" },
  detail: { fontSize: 13, fontFamily: "Figtree-Regular", color: "#94a3b8" },
  heading: { fontSize: 12, color: "#64748b", paddingHorizontal: 16, paddingTop: 8 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 16,
  },
});
