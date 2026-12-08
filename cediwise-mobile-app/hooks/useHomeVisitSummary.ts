import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";

import type { BudgetState } from "@/types/budget";
import {
  readHomeVisitBoundary,
  summarizeTransactionsSinceHomeVisit,
  writeHomeVisitBoundary,
} from "@/utils/homeVisitSummary";

type VisitWindow = {
  userId: string;
  since: number | null;
  enteredAt: number;
  ready: boolean;
};

/** Summarizes locally available expenses created between Home visits. */
export function useHomeVisitSummary(userId: string | null, budgetState: BudgetState | null) {
  const [visit, setVisit] = useState<VisitWindow | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setVisit(null);
        return;
      }

      let active = true;
      const enteredAt = Date.now();
      setVisit({ userId, since: null, enteredAt, ready: false });

      void readHomeVisitBoundary(userId).then((since) => {
        if (!active) return;
        setVisit({
          userId,
          since,
          enteredAt,
          ready: true,
        });
      });

      return () => {
        active = false;
        void writeHomeVisitBoundary(userId, Date.now());
      };
    }, [userId]),
  );

  return useMemo(() => {
    if (!userId || !budgetState || visit?.userId !== userId || !visit.ready) return null;
    return summarizeTransactionsSinceHomeVisit(
      userId,
      budgetState.transactions,
      visit.since,
      visit.enteredAt,
    );
  }, [budgetState, userId, visit]);
}
