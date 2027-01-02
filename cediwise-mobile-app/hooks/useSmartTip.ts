import { useRouter, type Href } from "expo-router";

import type { StackItem } from "@/components/CardStack";
import { useAuth } from "@/hooks/useAuth";
import { useTierContext } from "@/contexts/TierContext";
import { useToday } from "@/hooks/useAutomation";
import { useAutomationStore } from "@/stores/automationStore";
import { useBudgetStore } from "@/stores/budgetStore";
import type { SmartTipScreen } from "@/types/smartTip";
import { shouldShowBudgetEngineRecommendations } from "@/utils/budgetEngine";
import { budgetTips } from "@/utils/smartTips/budgetTips";
import { pickSmartTip } from "@/utils/smartTips/pickTip";

/** How long "Not useful" hides one kind of tip. */
const MUTE_DAYS = 30;

/** The one tip worth showing here, ready for a card stack. Nothing when suggestions are switched off. */
export function useSmartTip(screen: Extract<SmartTipScreen, "home" | "budget">): StackItem | null {
  const router = useRouter();
  const { user } = useAuth();
  const { effectiveTier, canAccessAIChat } = useTierContext();
  const today = useToday();
  const state = useBudgetStore((store) => (store.userId === user?.id ? store.state : null));
  const { ready, userId, mutedTips, save } = useAutomationStore();
  const cycle = state?.cycles.find((c) => c.startDate <= today && c.endDate >= today);
  const coverage = state?.historyCoverage;
  // Part of the history would give wrong amounts.
  const complete = !!cycle && coverage?.state === "complete" && coverage.windowStart <= cycle.startDate;
  if (!ready || userId !== user?.id || !state || !cycle || !complete || !shouldShowBudgetEngineRecommendations(state.prefs?.budgetEngineMode)) return null;

  const now = new Date();
  const tip = pickSmartTip({
    tips: budgetTips({
      categories: state.categories.filter((c) => c.cycleId === cycle.id && !c.isArchived),
      transactions: state.transactions.filter((t) => t.cycleId === cycle.id), cycle, now, screen,
    }),
    mutedUntilByKind: mutedTips, tier: effectiveTier, now, screen,
  });
  if (!tip?.action) return null;
  const { action, kind, questions } = tip;
  return {
    id: tip.id, title: tip.title, body: tip.body,
    primary: { label: action.label, onPress: () => router.push(action.target as Href) },
    // Only fills in the question: sending it uses one of the day's questions.
    secondary: canAccessAIChat
      ? { label: "Ask about it", onPress: () => router.push({ pathname: "/budget/ai-chat", params: { draftMessage: questions[0] } }) }
      : undefined,
    dismiss: {
      label: "Not useful", accessibilityLabel: `Not useful, hide tips like this for ${MUTE_DAYS} days`,
      onPress: () => save((saved) => ({ mutedTips: { ...saved.mutedTips, [kind]: new Date(Date.now() + MUTE_DAYS * 86_400_000).toISOString() } })),
    },
  };
}
