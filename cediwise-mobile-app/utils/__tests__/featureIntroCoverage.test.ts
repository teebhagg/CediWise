import { readFileSync } from "fs";
import { join } from "path";

import { FEATURE_INTROS, type FeatureIntroKey } from "@/constants/featureIntros";

const SCREENS: Record<FeatureIntroKey, string> = {
  "ai-assistant": "components/features/ai/AIUnifiedChatPanel.tsx",
  "real-or-scam": "app/(tabs)/(home,budget,learn,business)/literacy/real-or-scam.tsx",
  debt: "app/(tabs)/(home,budget,learn,business)/debt-dashboard.tsx",
  "savings-vault": "app/(tabs)/(home,budget,learn,business)/vault.tsx",
  recurring: "app/(tabs)/(home,budget,learn,business)/recurring-expenses.tsx",
  "budget-categories": "app/(tabs)/(home,budget,learn,business)/budget/categories.tsx",
  "budget-income": "app/(tabs)/(home,budget,learn,business)/budget/income.tsx",
  "salary-calculator": "app/(tabs)/(home,budget,learn,business)/salary-calculator.tsx",
  "budget-insights": "app/(tabs)/(home,budget,learn,business)/budget/insights.tsx",
  "budget-templates": "app/(tabs)/(home,budget,learn,business)/budget-templates.tsx",
  "sme-ledger": "app/(sme)/index.tsx",
  "sme-threshold": "app/(tabs)/(home,budget,learn,business)/sme/threshold.tsx",
  "sync-queue": "app/(tabs)/(home,budget,learn,business)/queue/index.tsx",
};

describe("feature intro coverage", () => {
  it("every guide key has content and a screen mapping", () => {
    expect(Object.keys(SCREENS).sort()).toEqual(Object.keys(FEATURE_INTROS).sort());
  });

  it.each(Object.entries(SCREENS))("%s screen renders its guide sheet", (key, file) => {
    const source = readFileSync(join(__dirname, "../..", file), "utf8");
    expect(source).toContain(`useFeatureIntro("${key}"`);
    const camel = key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    expect(source.includes(`FEATURE_INTROS["${key}"]`) || source.includes(`FEATURE_INTROS.${camel}`)).toBe(true);
  });
});

it("a guide counts as seen only once its sheet is on a focused screen", () => {
  const read = (file: string) => readFileSync(join(__dirname, "../..", file), "utf8");
  const hook = read("hooks/useFeatureIntro.ts");
  expect(hook).toContain("useFocusEffect(");
  expect(hook.match(/writeFeatureIntroSeen\(featureKey/g)).toHaveLength(1);
  expect(hook).toContain("if (open && userId) void writeFeatureIntroSeen");
  expect(read("components/features/guides/FeatureIntroSheet.tsx")).toContain("if (isOpen) onOpenChange(true)");
});
