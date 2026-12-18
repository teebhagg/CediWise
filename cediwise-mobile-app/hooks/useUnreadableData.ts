import { useCallback, useEffect, useState } from "react";

import { acknowledgeQuarantined, countUnseenQuarantined, onUnreadableDataChanged } from "@/utils/quarantine";

/** Whether this account has unreadable saved data it has not been told about. */
export function useUnreadableData(userId: string | null | undefined) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!userId) {
      setCount(0);
      return;
    }
    let active = true;
    const refresh = () => {
      void countUnseenQuarantined(userId)
        .then((next) => { if (active) setCount(next); })
        .catch(() => undefined);
    };
    refresh();
    const unsubscribe = onUnreadableDataChanged(refresh);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [userId]);

  const acknowledge = useCallback(() => {
    if (userId) void acknowledgeQuarantined(userId).catch(() => undefined);
  }, [userId]);

  return { hasUnreadableData: count > 0, acknowledge };
}
