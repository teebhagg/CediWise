import { readFileSync } from "node:fs";
import path from "node:path";

import { BUNDLED_PLAN_PESEWAS, bundledPlanPrice } from "../planCatalog";

// The server plan amounts are the source of truth; the bundled fallback must match them.
const serverSource = readFileSync(
  path.join(__dirname, "../../../supabase/functions/_shared/plans.ts"),
  "utf8",
);

function serverAmount(planKey: string): number {
  const match = serverSource.match(
    new RegExp(`PLAN_AMOUNT_PESEWAS[^{]*\\{[\\s\\S]*?${planKey}:\\s*(\\d+)`),
  );
  if (!match) throw new Error(`server amount not found for ${planKey}`);
  return Number(match[1]);
}

describe("bundled plan price fallback", () => {
  it.each([
    ["budget_monthly", BUNDLED_PLAN_PESEWAS.budget.monthly],
    ["budget_quarterly", BUNDLED_PLAN_PESEWAS.budget.quarterly],
    ["sme_monthly", BUNDLED_PLAN_PESEWAS.sme.monthly],
    ["sme_quarterly", BUNDLED_PLAN_PESEWAS.sme.quarterly],
  ])("matches the server amount for %s", (planKey, bundled) => {
    expect(bundled).toBe(serverAmount(planKey));
  });

  it("formats the display strings the screens use", () => {
    expect(bundledPlanPrice("budget", "monthly")).toBe("GHS 19");
    expect(bundledPlanPrice("budget", "quarterly")).toBe("GHS 49");
    expect(bundledPlanPrice("sme", "monthly")).toBe("GHS 29");
    expect(bundledPlanPrice("sme", "quarterly")).toBe("GHS 75");
  });
});
