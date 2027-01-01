import { FieldError, Input, Label, TextField } from "heroui-native";
import { smoothCorners } from "@/constants/radius";
import React, { forwardRef, useState } from "react";
import { Platform, TextInput, TextInputProps, View } from "react-native";
import { useKwadwoWatch } from "./mascot/kwadwoAttention";
import { useKeyboardCentering } from "./common/KeyboardCenteringScrollView";

const PLACEHOLDER_COLOR = "rgba(148,163,184,0.6)";

export type AppTextFieldProps = Omit<TextInputProps, "style"> & {
  /* Prefix icon */
  prefixIcon?: React.ReactNode;
  /* Suffix icon */
  suffixIcon?: React.ReactNode;
  /** Label shown above the input (e.g. "Name", "Amount (GHS)") */
  label?: string;
  /** Error message shown below the input; when set, input border shows error state */
  error?: string;
  /** Optional class name for the wrapper View */
  containerClassName?: string;
  /** Optional class name for the TextInput */
  inputClassName?: string;
};

export const AppTextField = forwardRef<React.ComponentRef<typeof TextInput>, AppTextFieldProps>(
  function AppTextField(
    {
      prefixIcon,
      suffixIcon,
      label,
      error,
      containerClassName,
      inputClassName,
      placeholderTextColor = PLACEHOLDER_COLOR,
      returnKeyType = "done",
      onFocus,
      onBlur,
      onChangeText,
      ...rest
    },
    ref,
  ) {
    const [focused, setFocused] = useState(false);
    const inputRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);

    // Merge the forwarded ref with our internal ref so the centering logic
    // can call measureLayout() on the native node, and parent screens can
    // still call .focus() / .blur() via the forwarded ref.
    const mergedRef = (node: React.ComponentRef<typeof TextInput> | null) => {
      inputRef.current = node;
      if (typeof ref === "function") {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    };

    // Provided by the nearest KeyboardCenteringScrollView ancestor.
    // Null when AppTextField is rendered outside that context (no-op).
    const kwadwo = useKwadwoWatch(inputRef);
    const centering = useKeyboardCentering();

    const stateClass = error
      ? "border-red-500/45 border-2"
      : // Changing the ring on focus resets EditText padding on Android, which
        // drops the text under the prefix icon.
        focused && !(Platform.OS === "android" && prefixIcon)
        ? "ring-2 ring-emerald-500/20"
        : "ring-1 ring-white/10";

    return (
      <View className={containerClassName}>
        <TextField isInvalid={!!error}>
          {prefixIcon && (
            <View className="absolute left-3 top-1/2 -translate-y-1/2 z-10" pointerEvents="none">
              {prefixIcon}
            </View>
          )}
          {label ? <Label>{label}</Label> : null}
          {suffixIcon && (
            <View className="absolute right-3 top-1/2 -translate-y-1/2">
              {suffixIcon}
            </View>
          )}
          <Input
            ref={mergedRef as React.ComponentProps<typeof Input>["ref"]}
            returnKeyType={returnKeyType}
            placeholderTextColor={PLACEHOLDER_COLOR}
            style={[smoothCorners, prefixIcon ? { paddingLeft: 40 } : null]}
            // The visible label is a separate view; screen readers need it on the input.
            accessibilityLabel={label}
            {...rest}
            onChangeText={(text) => {
              kwadwo.type(text.length);
              onChangeText?.(text);
            }}
            onFocus={(e) => {
              setFocused(true);
              kwadwo.focus(rest.value?.length ?? 0);
              // Trigger measurement-based centering when inside a
              // KeyboardCenteringScrollView. No-op when centering is null.
              if (centering?.scrollToCenter && inputRef.current) {
                centering.scrollToCenter(inputRef);
              }
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              kwadwo.blur();
              onBlur?.(e);
            }}
            className={`rounded-input ${stateClass} ${inputClassName || ""}`}
          />
          <FieldError>{error}</FieldError>
        </TextField>
      </View>
    );
  },
);
