import * as Haptics from "expo-haptics";
import { Menu } from "heroui-native";
import { ListPlus, Plus } from "lucide-react-native";
import { StyleSheet } from "react-native";

import { Pressable } from "@/components/PlatformPressable";

export type AddExpenseMenuProps = {
  onBatchAdd: () => void;
  onSingleExpense: () => void;
};

export function AddExpenseMenu({ onBatchAdd, onSingleExpense }: AddExpenseMenuProps) {
  const choose = (action: () => void) => () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    action();
  };

  return (
    <Menu
      onOpenChange={(isOpen) => {
        if (isOpen) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }}
    >
      <Menu.Trigger asChild>
        <Pressable
          style={styles.trigger}
          className="rounded-full bg-emerald-500"
          accessibilityLabel="Add expense"
          accessibilityRole="button"
        >
          <Plus size={22} color="#020617" />
        </Pressable>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Overlay />
        <Menu.Content
          presentation="popover"
          placement="bottom"
          align="center"
          className="bg-[rgba(18,22,33,0.98)] rounded-lg min-w-[200px]"
        >
          <Menu.Group>
            <Menu.Item id="batch-add" onPress={choose(onBatchAdd)} style={styles.item}>
              <ListPlus size={18} color="#f8fafc" />
              <Menu.ItemTitle className="font-semibold text-slate-50">Batch Add</Menu.ItemTitle>
            </Menu.Item>
            <Menu.Item id="single-expense" onPress={choose(onSingleExpense)} style={styles.item}>
              <Plus size={18} color="#f8fafc" />
              <Menu.ItemTitle className="font-semibold text-slate-50">Single Expense</Menu.ItemTitle>
            </Menu.Item>
          </Menu.Group>
        </Menu.Content>
      </Menu.Portal>
    </Menu>
  );
}

const styles = StyleSheet.create({
  trigger: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  item: { flexDirection: "row", alignItems: "center", gap: 12, padding: 32 },
});
