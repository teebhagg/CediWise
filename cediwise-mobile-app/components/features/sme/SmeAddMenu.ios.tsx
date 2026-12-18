import { Button, Host, Image, Menu } from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  background,
  environment,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import * as Haptics from "expo-haptics";

import type { SmeAddMenuProps } from "./SmeAddMenu";

/** iOS uses the system SwiftUI pull-down menu, the same control the expenses header uses. */
export function SmeAddMenu({ onAddEntries, onPasteMomo, onScanReceipt }: SmeAddMenuProps) {
  const choose = (action: () => void) => () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    action();
  };

  return (
    <Host matchContents colorScheme="dark">
      <Menu
        modifiers={[accessibilityLabel("Add business entries"), environment("colorScheme", "dark")]}
        label={
          <Image
            systemName="plus"
            size={20}
            color="#020617"
            modifiers={[frame({ width: 44, height: 44 }), background("#10B981", shapes.circle())]}
          />
        }
      >
        <Button label="Add sales or expenses" systemImage="text.badge.plus" onPress={choose(onAddEntries)} />
        <Button label="Paste MoMo messages" systemImage="doc.on.clipboard" onPress={choose(onPasteMomo)} />
        <Button label="Scan receipt" systemImage="viewfinder" onPress={choose(onScanReceipt)} />
      </Menu>
    </Host>
  );
}
