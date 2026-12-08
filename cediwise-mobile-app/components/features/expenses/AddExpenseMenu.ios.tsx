import { Button, Host, Image, Menu } from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  background,
  environment,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import * as Haptics from "expo-haptics";

import type { AddExpenseMenuProps } from "./AddExpenseMenu";

/** iOS uses the system SwiftUI pull-down menu. */
export function AddExpenseMenu({ onBatchAdd, onSingleExpense }: AddExpenseMenuProps) {
  const choose = (action: () => void) => () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    action();
  };

  return (
    <Host matchContents colorScheme="dark">
      <Menu
        modifiers={[accessibilityLabel("Add expense"), environment("colorScheme", "dark")]}
        label={
          <Image
            systemName="plus"
            size={20}
            color="#020617"
            modifiers={[frame({ width: 44, height: 44 }), background("#10B981", shapes.circle())]}
          />
        }
      >
        <Button label="Batch Add" systemImage="text.badge.plus" onPress={choose(onBatchAdd)} />
        <Button label="Single Expense" systemImage="plus" onPress={choose(onSingleExpense)} />
      </Menu>
    </Host>
  );
}
