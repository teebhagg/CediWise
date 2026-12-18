import {
  Host,
  HStack as NativeHStack,
  Image as NativeImage,
  Picker as NativePicker,
  Text as NativeText,
} from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  buttonBorderShape,
  buttonStyle,
  frame,
  foregroundColor,
  font,
  lineLimit,
  pickerStyle,
  tag,
  truncationMode,
  tint,
} from "@expo/ui/swift-ui/modifiers";

import type { ExpenseCategoryDropdownProps } from "./ExpenseCategoryDropdown";

/** A native SwiftUI picker keeps category selection native inside the expense sheet. */
export function ExpenseCategoryDropdown({
  accessibilityLabel: controlLabel,
  value,
  placeholder,
  options,
  onSelect,
}: ExpenseCategoryDropdownProps) {
  const selectedLabel = options.find((option) => option.id === value)?.label ?? placeholder;

  return (
    <Host style={{ width: "100%", height: 48 }}>
      <NativePicker
        label={(
          <NativeHStack alignment="center" spacing={8}>
            <NativeText
              modifiers={[
                foregroundColor("#F1F5F9"),
                font({ size: 15, weight: "medium" }),
                lineLimit(1),
                truncationMode("tail"),
                frame({ maxWidth: 10000 }),
              ]}
            >
              {selectedLabel}
            </NativeText>
            <NativeImage
              systemName="chevron.down"
              size={12}
              modifiers={[foregroundColor("#94A3B8")]}
            />
          </NativeHStack>
        )}
        selection={value ?? ""}
        onSelectionChange={(next) => {
          if (typeof next === "string" && next) onSelect(next);
        }}
        modifiers={[
          pickerStyle("menu"),
          buttonStyle("bordered"),
          buttonBorderShape("roundedRectangle", 12),
          tint("#94A3B8"),
          frame({ maxWidth: 10000, minHeight: 48 }),
          accessibilityLabel(controlLabel),
        ]}
      >
        <NativeText modifiers={[tag(""), foregroundColor("#94A3B8")]}>
          {placeholder}
        </NativeText>
        {options.map((option) => (
          <NativeText
            key={option.id}
            modifiers={[
              tag(option.id),
              foregroundColor("#F1F5F9"),
            ]}
          >
            {option.label}
          </NativeText>
        ))}
      </NativePicker>
    </Host>
  );
}
