import { HeaderFilterChip } from "@/components/header/HeaderFilterChip";

export type NativeFilterChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

/** Expo UI chip: SwiftUI here, Material 3 in the `.android` variant. */
export function NativeFilterChip(props: NativeFilterChipProps) {
  return <HeaderFilterChip {...props} />;
}
