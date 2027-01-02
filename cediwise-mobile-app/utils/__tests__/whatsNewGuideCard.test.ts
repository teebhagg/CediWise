import React, { type ReactElement, type ReactNode } from "react";
import { WhatsNewGuideCard } from "@/components/features/home/WhatsNewGuideCard";

jest.mock("react-native", () => ({ View: "view", Text: "text" }));
jest.mock("@/components/Card", () => ({ Card: "card" }));
jest.mock("@/components/PlatformPressable", () => ({ Pressable: "pressable" }));
jest.mock("@/components/PrimaryButton", () => ({ PrimaryButton: "primary-button" }));
jest.mock("@/components/SecondaryButton", () => ({ SecondaryButton: "secondary-button" }));
jest.mock("lucide-react-native", () => ({ X: "close-icon" }));
jest.mock("@/components/mascot/Kwadwo", () => ({ Kwadwo: "kwadwo" }));

type ElementProps = {
  children?: ReactNode;
  accessibilityLabel?: string;
  onPress?: () => void;
};

function findElements(node: ReactNode, type: string): ReactElement<ElementProps>[] {
  if (Array.isArray(node)) return node.flatMap((child) => findElements(child, type));
  if (!React.isValidElement<ElementProps>(node)) return [];
  const matches = node.type === type ? [node] : [];
  return [...matches, ...findElements(node.props.children, type)];
}

describe("WhatsNewGuideCard rendered contract", () => {
  it("exposes the entry and opens or snoozes it through the labeled actions", () => {
    const onOpen = jest.fn();
    const onLater = jest.fn();
    const onDismiss = jest.fn();
    const card = WhatsNewGuideCard({
      title: "A clearer budget view",
      body: "Review your allocations before applying them.",
      canSnooze: true,
      onOpen,
      onLater,
      onDismiss,
    });

    const labels = findElements(card, "text").map((element) => element.props.children);
    expect(labels).toContain("What’s new");
    expect(labels).toContain("A clearer budget view");
    expect(labels).toContain("Review your allocations before applying them.");

    const primary = findElements(card, "primary-button")[0];
    const later = findElements(card, "secondary-button")[0];
    const dismiss = findElements(card, "pressable")[0];
    expect(primary.props.accessibilityLabel).toBe("See how: A clearer budget view");
    expect(later.props.accessibilityLabel).toBe("Remind me later: A clearer budget view");
    expect(dismiss.props.accessibilityLabel).toBe("Dismiss A clearer budget view");

    primary.props.onPress?.();
    later.props.onPress?.();
    dismiss.props.onPress?.();
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onLater).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("replaces Later with Dismiss when snoozes are exhausted", () => {
    const onOpen = jest.fn();
    const onLater = jest.fn();
    const onDismiss = jest.fn();
    const card = WhatsNewGuideCard({
      title: "New feature",
      body: "Details",
      canSnooze: false,
      onOpen,
      onLater,
      onDismiss,
    });

    expect(findElements(card, "pressable")).toHaveLength(0);
    const secondary = findElements(card, "secondary-button")[0];
    expect(secondary.props.accessibilityLabel).toBe("Dismiss New feature");
    secondary.props.onPress?.();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onLater).not.toHaveBeenCalled();
  });
});
