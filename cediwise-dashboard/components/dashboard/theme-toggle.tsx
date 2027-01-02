"use client";

import { Button } from "@/components/ui/button";
import { toggleTheme } from "@/lib/theme";
import { Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

export function ThemeToggle() {
  return (
    <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Switch between light and dark mode" title="Light or dark mode">
      <HugeiconsIcon icon={Moon02Icon} strokeWidth={2} className="dark:hidden" />
      <HugeiconsIcon icon={Sun03Icon} strokeWidth={2} className="hidden dark:block" />
    </Button>
  );
}
