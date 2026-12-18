import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import type { FeatureIntroKey } from "@/constants/featureIntros";
import { readFeatureIntroSeen, writeFeatureIntroSeen } from "@/utils/featureIntroStorage";

/** Opens the guide once per account and remembers it when the sheet shows. `open` lets the screen reopen it on demand. */
export function useFeatureIntro(featureKey: FeatureIntroKey, userId: string | null | undefined) {
  const [isOpen, setIsOpen] = useState(false);

  // Focus, not mount: tab screens mount before anyone has visited them.
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      void readFeatureIntroSeen(featureKey, userId).then((seen) => {
        if (!cancelled && !seen) setIsOpen(true);
      });
      return () => {
        cancelled = true;
      };
    }, [featureKey, userId]),
  );

  // The sheet reports `true` once it is on screen; only then is the guide seen.
  const onOpenChange = useCallback(
    (open: boolean) => {
      setIsOpen(open);
      if (open && userId) void writeFeatureIntroSeen(featureKey, userId);
    },
    [featureKey, userId],
  );

  const open = useCallback(() => setIsOpen(true), []);

  return { isOpen, onOpenChange, open };
}
