export const TIER_PRICES: Record<string, number> = {
  free: 0,
  budget: 15, // GHS/month
  sme: 25, // GHS/month
};

export const TIER_QUARTERLY_PRICES: Record<string, number> = {
  budget: 39, // GHS/quarter
  sme: 65, // GHS/quarter
};


export const TIER_LABELS: Record<string, string> = {
  free: "Free",
  budget: "Smart Budget",
  sme: "SME Ledger",
};
