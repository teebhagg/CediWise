import { useCallback, useEffect, useState } from "react";

import type { FeatureIntroKey } from "@/constants/featureIntros";
import { readFeatureIntroSeen, writeFeatureIntroSeen } from "@/utils/featureIntroStorage";

/** Opens the guide once per account, then remembers it. `open` lets the screen reopen it on demand. */
export function useFeatureIntro(featureKey: FeatureIntroKey, userId: string | null | undefined) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void readFeatureIntroSeen(featureKey, userId).then((seen) => {
      if (!cancelled && !seen) {
        // Mark seen when it opens, not when it closes: navigating away also closes the sheet.
        setIsOpen(true);
        void writeFeatureIntroSeen(featureKey, userId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [featureKey, userId]);

  const onOpenChange = useCallback(
    (open: boolean) => {
      setIsOpen(open);
    },
    [],
  );

  const open = useCallback(() => setIsOpen(true), []);

  return { isOpen, onOpenChange, open };
}
