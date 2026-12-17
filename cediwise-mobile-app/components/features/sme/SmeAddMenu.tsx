import * as Haptics from "expo-haptics";
import { Menu } from "heroui-native";
import { ClipboardPaste, ListPlus, ScanLine } from "lucide-react-native";
import { StyleSheet } from "react-native";

import { Pressable } from "@/components/PlatformPressable";

export type SmeAddMenuProps = {
  onAddEntries: () => void;
  onPasteMomo: () => void;
  onScanReceipt: () => void;
};

/** Primary header action for the SME ledger: one menu for every way to add entries. */
export function SmeAddMenu({ onAddEntries, onPasteMomo, onScanReceipt }: SmeAddMenuProps) {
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
          accessibilityLabel="Add business entries"
          accessibilityRole="button"
        >
          <ListPlus size={20} color="#020617" />
        </Pressable>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Overlay />
        <Menu.Content
          presentation="popover"
          placement="bottom"
          align="end"
          className="bg-[rgba(18,22,33,0.98)] rounded-lg min-w-[220px]"
        >
          <Menu.Group>
            <Menu.Item id="add-entries" onPress={choose(onAddEntries)} style={styles.item}>
              <ListPlus size={18} color="#f8fafc" />
              <Menu.ItemTitle className="font-semibold text-slate-50">Add sales or expenses</Menu.ItemTitle>
            </Menu.Item>
            <Menu.Item id="paste-momo" onPress={choose(onPasteMomo)} style={styles.item}>
              <ClipboardPaste size={18} color="#f8fafc" />
              <Menu.ItemTitle className="font-semibold text-slate-50">Paste MoMo messages</Menu.ItemTitle>
            </Menu.Item>
            <Menu.Item id="scan-receipt" onPress={choose(onScanReceipt)} style={styles.item}>
              <ScanLine size={18} color="#f8fafc" />
              <Menu.ItemTitle className="font-semibold text-slate-50">Scan receipt</Menu.ItemTitle>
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
