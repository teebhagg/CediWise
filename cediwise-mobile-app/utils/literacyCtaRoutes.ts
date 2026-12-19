/**
 * Maps `feature://` lesson links to screens that exist. Lesson content can come
 * from the database, so a link with no screen returns null and is not shown.
 */
const FEATURE_ROUTES: Record<string, string> = {
  "feature://salary-calculator": "/salary-calculator",
  "feature://tax-calculator": "/salary-calculator",
  "feature://budget-builder": "/(tabs)/(budget)",
  "feature://budget-builder-v1": "/literacy/calculator/budget-builder-v1",
  "feature://savings-goal": "/literacy/calculator/savings-goal-v1",
  "feature://tbill-calculator": "/literacy/calculator/tbill-simulator-v1",
  "feature://tbill-tracker": "/literacy/calculator/tbill-simulator-v1",
  "feature://investment-goal": "/literacy/calculator/investment-v1",
  "feature://retirement-calc": "/literacy/calculator/investment-v1",
  "feature://loan-calculator": "/literacy/calculator/loan-amortization-v1",
  "feature://debt-planner": "/debt-dashboard",
  "feature://sme-tools": "/(tabs)/(business)",
};

export function resolveCtaRoute(destination: string): string | null {
  if (!destination.startsWith("feature://")) return destination;
  return FEATURE_ROUTES[destination] ?? null;
}
