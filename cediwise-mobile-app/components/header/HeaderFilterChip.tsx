import React from "react";

import { IOSHeaderButton } from "@/components/header/IOSHeaderButton";

/** iOS-only header filter chip: clear glass, green when selected. */
export function HeaderFilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <IOSHeaderButton
      standalone
      button={{
        id: `filter-${label}`,
        label,
        accessibilityLabel: selected ? `${label}, selected` : label,
        variant: selected ? "primary" : "secondary",
        onPress,
      }}
    />
  );
}
