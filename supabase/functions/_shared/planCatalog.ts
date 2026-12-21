import { PLAN_MOMO_CHARGE } from "./plans.ts";

export const MOBILE_PLAN_CATALOG = {
  schema_version: 1,
  plans: [
    {
      tier: "budget",
      name: "Smart Budget",
      description: "Budgeting, debt & insights",
      features: [
        "Everything in Free",
        "Smart budgeting & progress bars",
        "Debt dashboard & payoff plans",
        "Recurring expenses & insights",
        "Interactive charts & graphs",
      ],
      monthly: { plan_key: "budget_monthly", amount_pesewas: PLAN_MOMO_CHARGE.budget_monthly.amount_pesewas },
      quarterly: { plan_key: "budget_quarterly", amount_pesewas: PLAN_MOMO_CHARGE.budget_quarterly.amount_pesewas },
      yearly: { plan_key: "budget_yearly", amount_pesewas: PLAN_MOMO_CHARGE.budget_yearly.amount_pesewas },
    },
    {
      tier: "sme",
      name: "SME Ledger",
      description: "Business finance suite",
      features: [
        "Everything in Smart Budget",
        "Sales & expenses ledger",
        "Automatic 20% VAT calculations",
        "GHS 750k registration monitor",
        "Monthly business reports",
        "CSV export for accountants",
      ],
      monthly: { plan_key: "sme_monthly", amount_pesewas: PLAN_MOMO_CHARGE.sme_monthly.amount_pesewas },
      quarterly: { plan_key: "sme_quarterly", amount_pesewas: PLAN_MOMO_CHARGE.sme_quarterly.amount_pesewas },
      yearly: { plan_key: "sme_yearly", amount_pesewas: PLAN_MOMO_CHARGE.sme_yearly.amount_pesewas },
    },
  ],
} as const;
