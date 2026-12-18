import { useAppToast } from "@/hooks/useAppToast";
import { useAuth } from "@/hooks/useAuth";
import { useBudget } from "@/hooks/useBudget";
import { trackBudgetEnforcementChanged } from "@/utils/budgetAnalytics";
import { modeAfterSwitch, normalizeBudgetEngineMode } from "@/utils/budgetEngine";
import { DEFAULT_BUDGET_ENFORCEMENT, normalizeBudgetEnforcement } from "@/utils/budgetPlanConstants";
import { log } from "@/utils/logger";
import * as Haptics from "expo-haptics";
import { useRef, useState } from "react";
import { Switch, Text, View } from "react-native";
import { ListGroup, Separator } from "heroui-native";

export function BudgetAutomationList() {
  const { showInfo } = useAppToast();
  const { user } = useAuth();
  // The budget data hook only: the full screen state is far heavier to mount.
  const budget = useBudget(user?.id);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const mode = normalizeBudgetEngineMode(budget.state?.prefs?.budgetEngineMode ?? null);
  const enforcement = normalizeBudgetEnforcement(
    budget.state?.prefs?.budgetEnforcement ?? DEFAULT_BUDGET_ENFORCEMENT,
  );

  const save = async (write: () => Promise<unknown>) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    void Haptics.selectionAsync().catch(() => {});
    try {
      await write();
    } catch (e) {
      log.error("Budget setting update failed:", e);
      showInfo("Sync pending", "Your change was saved on this phone and will retry syncing.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const rows = [
    {
      title: "Move unspent money to Savings",
      description: "At the end of each cycle, without asking first.",
      value: mode === "auto_apply_safe_rules",
      onChange: (on: boolean) => save(() => budget.updateBudgetEngineMode(modeAfterSwitch(mode, "autoSave", on))),
    },
    {
      title: "Show budget suggestions",
      description: "Ideas for moving money between your limits.",
      value: mode !== "manual_off",
      onChange: (on: boolean) => save(() => budget.updateBudgetEngineMode(modeAfterSwitch(mode, "suggestions", on))),
    },
    {
      title: "Block plans above take-home pay",
      description: "When off, you get a warning and can continue.",
      value: enforcement === "strict",
      onChange: (on: boolean) =>
        save(async () => {
          const next = on ? "strict" : "flexible";
          await budget.updateBudgetEnforcement(next);
          trackBudgetEnforcementChanged({ from: enforcement, to: next });
        }),
    },
  ];

  return (
    <ListGroup variant="tertiary" className="rounded-xl overflow-hidden bg-[rgba(18,22,33,0.9)]">
      {rows.map((row, index) => (
        <View key={row.title}>
          {index > 0 ? <Separator className="mx-4" /> : null}
          {/* A plain row: ListGroup.Item would merge the switch into one disabled element for screen readers. */}
          <View className="flex-row items-center gap-3 p-4">
            <View className="flex-1">
              <Text className="text-white text-base font-medium">{row.title}</Text>
              <Text className="text-slate-400 text-sm mt-0.5">{row.description}</Text>
            </View>
            <Switch
              accessibilityLabel={row.title}
              accessibilityHint={row.description}
              value={row.value}
              disabled={saving}
              onValueChange={row.onChange}
              trackColor={{ false: "#334155", true: "#22C55E" }}
              thumbColor="#fff"
            />
          </View>
        </View>
      ))}
    </ListGroup>
  );
}
