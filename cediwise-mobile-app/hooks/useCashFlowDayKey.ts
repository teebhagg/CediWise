import { useEffect, useState } from "react";
import { getCashFlowDateKey } from "@/utils/cashFlow";

/** Refresh date-bound forecasts when the Ghana budget day changes at midnight. */
export function useCashFlowDayKey(): string {
  const [dayKey, setDayKey] = useState(() => getCashFlowDateKey(new Date()));

  useEffect(() => {
    const interval = setInterval(() => {
      const nextDayKey = getCashFlowDateKey(new Date());
      setDayKey((current) => current === nextDayKey ? current : nextDayKey);
    }, 60_000);
    return () => clearInterval(interval);
  }, []);

  return dayKey;
}
