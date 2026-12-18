import { Button, Host, OutlinedButton, Text } from "@expo/ui/jetpack-compose";
import { semantics } from "@expo/ui/jetpack-compose/modifiers";

import type { NativeFilterChipProps } from "./NativeFilterChip";

/**
 * Expo UI pill chip matching the iOS one: emerald fill when selected, dark with
 * a hairline border otherwise. Compose buttons are pill-shaped by default,
 * which its FilterChip is not.
 */
export function NativeFilterChip({ label, selected, onPress }: NativeFilterChipProps) {
  const Chip = selected ? Button : OutlinedButton;

  return (
    <Host matchContents colorScheme="dark">
      <Chip
        onClick={onPress}
        // Colour alone shows selection; say it for TalkBack.
        modifiers={selected ? [semantics({ contentDescription: `${label}, selected` })] : []}
        colors={{
          containerColor: selected ? "#10B981" : "#141414",
          contentColor: selected ? "#020617" : "#F8FAFC",
        }}
        contentPadding={{ start: 20, end: 20, top: 10, bottom: 10 }}
      >
        <Text>{label}</Text>
      </Chip>
    </Host>
  );
}
