import type { AIBudgetAnalysis } from "@/types/ai";
import { formatCurrency } from "@/utils/formatCurrency";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import { useMemo } from "react";
import { LayoutAnimation, Platform, ActivityIndicator, Text, UIManager, View } from "react-native";
import { Pressable } from "@/components/PlatformPressable";
import { Card } from "@/components/Card";
import { Kwadwo } from "@/components/mascot/Kwadwo";

if (
  Platform.OS === "android" &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface AIInsightsCollapsibleProps {
  analysis: AIBudgetAnalysis | null;
  isLoading: boolean;
  error: string | null;
  open: boolean;
  onToggle: () => void;
  onRetry: () => void;
  onAskAI?: (message: string) => void;
}

function riskLabel(r: string): string {
  if (r === "low") return "Low";
  if (r === "high") return "High";
  return "Medium";
}

export function AIInsightsCollapsible({
  analysis,
  isLoading,
  error,
  open,
  onToggle,
  onRetry,
  onAskAI,
}: AIInsightsCollapsibleProps) {
  const summaryLine = useMemo(() => {
    if (!analysis) return "See what stands out and what to do next";
    const n = analysis.insights.length;
    const tips = analysis.recommendations.length;
    return `${n} insights · forecast · ${tips} tips`;
  }, [analysis]);

  return (
    <View className="mt-6 rounded-md border border-emerald-500/30 bg-emerald-950/25 overflow-hidden">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          onToggle();
        }}
        className="flex-row items-center justify-between px-4 py-3 active:opacity-90">
        <View className="flex-row items-center gap-2 flex-1">
          <Kwadwo size={44} />
          <View className="flex-1">
            <Text className="text-white font-semibold text-sm">AI Insights</Text>
            <Text className="text-white/50 text-xs mt-0.5">{summaryLine}</Text>
          </View>
        </View>
        {open ? (
          <ChevronUp size={20} color="#94A3B8" />
        ) : (
          <ChevronDown size={20} color="#94A3B8" />
        )}
      </Pressable>

      {open && !analysis ? (
        <View className="border-t border-white/10 px-4 py-4 flex-row items-center gap-3">
          {error && !isLoading ? (
            <>
              <Text className="text-white/70 text-sm flex-1">
                {error === "ai_monthly_cost_limit_reached"
                  ? "You've used this month's AI allowance. It starts again on the 1st."
                  : error === "ai_consent_required"
                    ? "AI assistance is off. Turn it on in Profile → AI and memory."
                    : "We couldn't load your insights."}
              </Text>
              {error === "ai_monthly_cost_limit_reached" || error === "ai_consent_required" ? null : (
                <Pressable accessibilityRole="button" onPress={onRetry} hitSlop={10}>
                  <Text className="text-emerald-400 text-sm font-semibold">Try again</Text>
                </Pressable>
              )}
            </>
          ) : (
            <>
              <ActivityIndicator color="#34D399" size="small" />
              <Text className="text-white/70 text-sm flex-1">Reading your budget…</Text>
            </>
          )}
        </View>
      ) : null}

      {open && analysis ? (
        <View className="border-t border-white/10 px-4 py-3 gap-4">
          <View className="gap-2">
            {analysis.insights.map((ins) => (
              <View key={ins.id} className="gap-0.5">
                <Text className="text-white text-sm font-semibold">{ins.title}</Text>
                <Text className="text-white/70 text-xs leading-5">{ins.description}</Text>
                <View className="flex-row items-center justify-between gap-2 mt-0.5">
                  <Text className="text-emerald-300 text-[11px]">
                    {[ins.category, ins.impactGhs > 0 ? `heading ₵${formatCurrency(ins.impactGhs)} over` : ""].filter(Boolean).join(" · ")}
                  </Text>
                  {onAskAI && (
                    <Pressable
                      onPress={() => onAskAI(`Regarding the insight "${ins.title}": ${ins.description} What's driving this and how can I get back on track?`)}
                    >
                      <Text className="text-emerald-400 text-[11px] font-medium">Discuss →</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            ))}
          </View>

          <Card padding="sm" className="gap-1">
            <Text className="text-white/60 text-xs uppercase tracking-wide">If nothing changes</Text>
            <Text className="text-white text-sm">
              {[
                analysis.forecast.projectedSavings > 0 ? `₵${formatCurrency(analysis.forecast.projectedSavings)} can go to savings` : "",
                analysis.forecast.projectedEndBalance < 0
                  ? `You would be about ₵${formatCurrency(-analysis.forecast.projectedEndBalance)} short`
                  : analysis.forecast.projectedEndBalance >= 1
                    ? `about ₵${formatCurrency(analysis.forecast.projectedEndBalance)} left over`
                    : "",
              ].filter(Boolean).join(", ") || "Your income just covers this budget"}
            </Text>
            <Text className="text-white/70 text-xs mt-1">
              Risk: {riskLabel(analysis.forecast.riskLevel)}
            </Text>
          </Card>

          <View className="gap-2">
            <Text className="text-white/60 text-xs uppercase tracking-wide">
              Recommendations
            </Text>
            {analysis.recommendations.map((r) => (
              <View key={r.id} className="flex-row items-start gap-2">
                <Text className="text-white text-sm leading-5 flex-1">
                  • {r.action}{r.expectedSavingsGhs > 0 ? ` Could save about ₵${formatCurrency(r.expectedSavingsGhs)}.` : ""}
                </Text>
                {onAskAI && (
                  <Pressable
                    onPress={() => onAskAI(`I want to ${r.action.toLowerCase()}. What's a realistic plan I can start this week?`)}
                    className="mt-0.5"
                  >
                    <Text className="text-emerald-400 text-[11px] font-medium">How? →</Text>
                  </Pressable>
                )}
              </View>
            ))}
          </View>

          <Text className="text-white/60 text-xs leading-5">
            The facts and figures come from your budget. Only the recommendations are written by AI. Manage this in Profile → AI and memory.
          </Text>

          {analysis.healthNarrative ? (
            <Text className="text-white/60 text-xs leading-5 border-t border-white/10 pt-3">
              {analysis.healthNarrative}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
