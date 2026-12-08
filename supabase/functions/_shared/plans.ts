/**
 * Single source of truth for Paystack plan keys, amounts (pesewas), and labels.
 * Imported by paystack-initiate, paystack-momo-charge, and (via copy) documented for mobile.
 */

export const PLAN_KEY_TO_TIER: Record<string, "budget" | "sme"> = {
  budget_monthly: "budget",
  budget_quarterly: "budget",
  sme_monthly: "sme",
  sme_quarterly: "sme",
};

/** Canonical price in pesewas, shared by display quotes and payment paths. */
export const PLAN_AMOUNT_PESEWAS: Record<string, number> = {
  budget_monthly: 1500,
  budget_quarterly: 3900,
  sme_monthly: 2500,
  sme_quarterly: 6500,
};

/** Card: hosted init uses plan_code env + amount. */
export const PLAN_CARD_INIT: Record<
  string,
  { plan_code_env: string; amount_pesewas: number; label: string }
> = {
  budget_monthly: {
    plan_code_env: "PAYSTACK_PLAN_BUDGET_MONTHLY",
    amount_pesewas: PLAN_AMOUNT_PESEWAS.budget_monthly,
    label: "Smart Budget Monthly",
  },
  budget_quarterly: {
    plan_code_env: "PAYSTACK_PLAN_BUDGET_QUARTERLY",
    amount_pesewas: PLAN_AMOUNT_PESEWAS.budget_quarterly,
    label: "Smart Budget Quarterly",
  },
  sme_monthly: {
    plan_code_env: "PAYSTACK_PLAN_SME_MONTHLY",
    amount_pesewas: PLAN_AMOUNT_PESEWAS.sme_monthly,
    label: "SME Ledger Monthly",
  },
  sme_quarterly: {
    plan_code_env: "PAYSTACK_PLAN_SME_QUARTERLY",
    amount_pesewas: PLAN_AMOUNT_PESEWAS.sme_quarterly,
    label: "SME Ledger Quarterly",
  },
};

/** MoMo: direct /charge amount only (no Paystack plan object). */
export const PLAN_MOMO_CHARGE: Record<
  string,
  { amount_pesewas: number; label: string }
> = {
  budget_monthly: { amount_pesewas: PLAN_AMOUNT_PESEWAS.budget_monthly, label: "Smart Budget Monthly" },
  budget_quarterly: { amount_pesewas: PLAN_AMOUNT_PESEWAS.budget_quarterly, label: "Smart Budget Quarterly" },
  sme_monthly: { amount_pesewas: PLAN_AMOUNT_PESEWAS.sme_monthly, label: "SME Ledger Monthly" },
  sme_quarterly: { amount_pesewas: PLAN_AMOUNT_PESEWAS.sme_quarterly, label: "SME Ledger Quarterly" },
};
