"use client";

import { Button } from "@/components/ui/button";
import { CustomerSupportIcon, Mail01Icon, SmartPhone01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuickActions, type QuickAction, type QuickActionTarget } from "./store";

const ACTIONS = {
  case: { label: "Open a case", icon: CustomerSupportIcon },
  email: { label: "Email a customer", icon: Mail01Icon },
  sms: { label: "Text a customer", icon: SmartPhone01Icon },
} as const;

/** Starts an action. Without a target it first asks who the action is for. */
export function QuickActionButton({ action, target, label, variant = "outline" }: {
  action: QuickAction;
  target?: QuickActionTarget;
  label?: string;
  variant?: "default" | "outline";
}) {
  const openMenu = useQuickActions((state) => state.openMenu);
  const start = useQuickActions((state) => state.start);
  return (
    <Button variant={variant} onClick={() => (target ? start(action, target) : openMenu(action))}>
      <HugeiconsIcon icon={ACTIONS[action].icon} strokeWidth={2} /> {label ?? ACTIONS[action].label}
    </Button>
  );
}

export function QuickStart() {
  return (
    <div className="flex flex-wrap gap-2">
      <QuickActionButton action="case" />
      <QuickActionButton action="email" />
      <QuickActionButton action="sms" />
    </div>
  );
}
