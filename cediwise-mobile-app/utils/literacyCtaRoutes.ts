import { resolveWebUrl } from "./literacyWebLinks";

/**
 * Maps `feature://` lesson links to screens or official pages that exist. Lesson content can come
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
  "feature://investment-goal": "/literacy/calculator/savings-goal-v1",
  "feature://retirement-calc": "/literacy/calculator/savings-goal-v1",
  "feature://loan-calculator": "/literacy/calculator/loan-amortization-v1",
  "feature://debt-planner": "/debt-dashboard",
  "feature://sme-tools": "/(tabs)/(business)",
  "feature://sme-budget": "/(tabs)/(business)",
  "feature://sme-tax-estimator": "/literacy/calculator/vat-v1",
  "feature://fraud-guide": "/literacy/real-or-scam",
  "feature://complaint-guide": "https://sec.gov.gh/complaint/",
  "feature://consumer-rights": "https://www.bog.gov.gh/supervision-regulation/consumer-rights-and-responsibilities/",
  "feature://fund-finder": "https://licensees.sec.gov.gh/",
  "feature://pension-setup": "https://www.npra.gov.gh/service-providers/pension-fund-managers/",
  "feature://exchange-rate": "https://www.bog.gov.gh/treasury-and-the-markets/daily-interbank-fx-rates/",
};

export function resolveCtaRoute(destination: string): string | null {
  if (!destination.startsWith("feature://")) return destination.startsWith("http") ? resolveWebUrl(destination) : destination;
  return FEATURE_ROUTES[destination] ?? null;
}

type CtaCopy = { label: string; description?: string };
const SAVINGS_TARGET = "Work out what to put aside each month for a savings target.";

/** Lessons describe some tools that were never built. These say what the button opens instead. */
const CTA_COPY: Record<string, Partial<CtaCopy>> = {
  "feature://savings-goal": { description: SAVINGS_TARGET },
  "feature://investment-goal": { description: SAVINGS_TARGET },
  "feature://retirement-calc": { label: "Plan your retirement savings", description: SAVINGS_TARGET },
  "feature://tbill-tracker": { label: "Try the T-bill calculator", description: "See what a 91, 182 or 364-day bill could pay." },
  "feature://sme-tools": { label: "Open your business books", description: "Record sales and expenses in the Business tab." },
  "feature://sme-budget": { label: "Open your business books", description: "Record sales and expenses in the Business tab." },
  "feature://sme-tax-estimator": { label: "Estimate your VAT", description: "Work out VAT and levies on your sales and purchases." },
  "feature://fraud-guide": { label: "Practise spotting scams", description: "Play Real or Scam? with messages like the ones people get." },
  "feature://complaint-guide": { label: "Report an investment scam", description: "File a complaint with the SEC." },
  "feature://consumer-rights": { description: "Read your rights on the Bank of Ghana website." },
  "feature://fund-finder": { label: "Check a fund manager is licensed", description: "Look them up in the SEC’s list of licensed firms." },
  "feature://pension-setup": { label: "Find a pension fund manager", description: "See the list on the NPRA website." },
  "feature://exchange-rate": { label: "See today’s exchange rates", description: "Daily interbank rates from the Bank of Ghana." },
  "feature://debt-planner": { description: "Add your debts and follow what is left to pay." },
  "feature://loan-calculator": { description: "See the monthly payment and total interest." },
  "/literacy/calculator/cash-flow-v1": { description: "See what is left each month after expenses." },
};

export function getCtaCopy(section: CtaCopy & { destination: string }): CtaCopy {
  // The budget opens from several lessons; only this one promises a MoMo history.
  if (section.label === "Check your MoMo transaction history") {
    return { label: "Record your MoMo spending", description: "Add it to your budget to see where your money goes." };
  }
  return { label: section.label, description: section.description, ...CTA_COPY[section.destination] };
}
