import React from "react";
import { Button as HeroUIButton, type ButtonLabelProps, type ButtonRootProps } from "heroui-native";

import { normalizeButtonContent } from "@/components/ButtonText";
import { DESIGN_TOKENS } from "@/constants/designTokens";

type PlatformButtonProps = Omit<ButtonRootProps, "accessibilityValue"> & {
  accessibilityValue?: ButtonRootProps["accessibilityValue"] | string;
};

/** Shared app actions use HeroNative on iOS and Android. */
export const Button = Object.assign(
  function PlatformButton(props: PlatformButtonProps) {
    const { accessibilityValue, ...buttonProps } = props;
    return (
      <HeroUIButton
        {...(buttonProps as any)}
        accessibilityValue={
          (typeof accessibilityValue === "string"
            ? { text: accessibilityValue }
            : accessibilityValue) as any
        }
      >
        {normalizeButtonContent(props.children)}
      </HeroUIButton>
    );
  },
  {
    Label(props: ButtonLabelProps) {
      return (
        <HeroUIButton.Label
          {...props}
          className={[props.className, "font-normal"].filter(Boolean).join(" ")}
          style={[props.style, DESIGN_TOKENS.typography.buttonLabel]}
        />
      );
    },
    Background: HeroUIButton.Background,
  },
);
