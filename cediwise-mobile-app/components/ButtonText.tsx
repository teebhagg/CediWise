import React, { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { Text, type TextProps } from "react-native";

import { DESIGN_TOKENS } from "@/constants/designTokens";

type ButtonTextProps = TextProps & { className?: string };

function removeWeightClasses(className?: string): string | undefined {
  const result = className
    ?.split(/\s+/)
    .filter((token) => !/^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/.test(token))
    .join(" ");
  return result || undefined;
}

/** Text used for an action label; the design token always wins over local weights. */
export function ButtonText({ className, style, ...props }: ButtonTextProps) {
  return (
    <Text
      {...props}
      numberOfLines={props.numberOfLines ?? 1}
      className={removeWeightClasses(className)}
      style={[style, DESIGN_TOKENS.typography.buttonLabel]}
    />
  );
}

/** Enforce the same label token for nested text passed into shared button controls. */
export function normalizeButtonContent(node: ReactNode): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement(child)) return child;

    const element = child as ReactElement<{
      children?: ReactNode;
      className?: string;
      style?: TextProps["style"];
    }>;
    const normalizedChildren = normalizeButtonContent(element.props.children);

    if (element.type === Text) {
      return cloneElement(element, {
        className: removeWeightClasses(element.props.className),
        children: normalizedChildren,
        style: [element.props.style, DESIGN_TOKENS.typography.buttonLabel],
      });
    }

    return cloneElement(element, { children: normalizedChildren });
  });
}
