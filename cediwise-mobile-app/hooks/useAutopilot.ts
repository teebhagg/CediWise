import { useRef, useState } from "react";

import { useTierContext } from "@/contexts/TierContext";
import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import { useBudget } from "@/hooks/useBudget";
import { useAutomationStore } from "@/stores/automationStore";
import { autopilotState } from "@/utils/autopilot";
import { trackAutopilotChanged } from "@/utils/budgetAnalytics";
import { modeAfterSwitch, normalizeBudgetEngineMode } from "@/utils/budgetEngine";
import { log } from "@/utils/logger";

/** The Autopilot switch and its two parts: leftover money to Savings, and logging regular bills. */
export function useAutopilot() {
  const { user } = useAuth();
  const budget = useBudget(user?.id);
  const { canAccessBudget: paid, isLoading } = useTierContext();
  const { showInfo } = useAppToast();
  const { autoLogBills, ready, save } = useAutomationStore();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const mode = normalizeBudgetEngineMode(budget.state?.prefs?.budgetEngineMode ?? null);

  const setSavings = async (on: boolean) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await budget.updateBudgetEngineMode(modeAfterSwitch(mode, "autoSave", on));
    } catch (error) {
      log.error("Autopilot setting update failed:", error);
      showInfo("Sync pending", "Your change was saved on this phone and will retry syncing.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const setBills = (on: boolean) => save(() => ({ autoLogBills: on }));

  return {
    paid, saving, savings: mode === "auto_apply_safe_rules", bills: paid && autoLogBills,
    /** False until the plan and this phone's settings are known. */
    ready: ready && !isLoading,
    state: autopilotState({ mode, logsBills: autoLogBills, paid }),
    setSavings, setBills,
    setAll: (on: boolean) => {
      setBills(on);
      trackAutopilotChanged({ on });
      return setSavings(on);
    },
  };
}
