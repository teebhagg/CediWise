/**
 * The money rules the app shows, so the AI quotes the same figures. Mirrors
 * useHomeScreenState (take-home) and recurringHelpers (bills) in the mobile app.
 */
export type TaxRules = {
  employee_ssnit_rate: number;
  ssnit_monthly_cap: number;
  paye_brackets: { band_width: number | null; rate: number }[];
};

/** Used only when tax_config cannot be read; same schedule as the app's fallback. */
export const FALLBACK_TAX_RULES: TaxRules = {
  employee_ssnit_rate: 0.055,
  ssnit_monthly_cap: 69000,
  paye_brackets: [
    { band_width: 588, rate: 0 },
    { band_width: 80, rate: 0.05 },
    { band_width: 100, rate: 0.1 },
    { band_width: 2900, rate: 0.175 },
    { band_width: 16000, rate: 0.25 },
    { band_width: 30332, rate: 0.3 },
    { band_width: null, rate: 0.35 },
  ],
};

export type IncomeRow = { amount: number | string; type?: string | null; apply_deductions?: boolean | null };
export type RecurringRow = {
  amount: number | string;
  frequency?: string | null;
  is_active?: boolean | null;
  start_date?: string | null;
  end_date?: string | null;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const positive = (n: unknown) => Math.max(0, Number(n) || 0);

/** Only the primary salary marked for deductions is taxed; other income counts in full. */
export function monthlyTakeHome(sources: IncomeRow[], rules: TaxRules) {
  let gross = 0, ssnit = 0, paye = 0;
  for (const source of sources) {
    const amount = positive(source.amount);
    gross += amount;
    if (source.type !== "primary" || !source.apply_deductions) continue;
    const own = round2(Math.min(amount, Number(rules.ssnit_monthly_cap)) * Number(rules.employee_ssnit_rate));
    let left = amount - own, tax = 0;
    for (const band of rules.paye_brackets) {
      const taxed = Math.min(Math.max(left, 0), band.band_width ?? Infinity);
      tax += taxed * Number(band.rate);
      left -= taxed;
    }
    ssnit += own;
    paye += round2(tax);
  }
  return { gross: round2(gross), ssnit: round2(ssnit), paye: round2(paye), net: round2(gross - ssnit - paye) };
}

const PER_MONTH: Record<string, number> = { weekly: 52 / 12, bi_weekly: 26 / 12, quarterly: 1 / 3, annually: 1 / 12 };

/** Bills in force on `today` (YYYY-MM-DD), converted to a monthly amount. */
export function monthlyRecurring(rows: RecurringRow[], today: string): number {
  return round2(rows.reduce((sum, row) => {
    if (!row.is_active) return sum;
    if (row.end_date && row.end_date < today) return sum;
    if (row.start_date && row.start_date > today) return sum;
    return sum + positive(row.amount) * (PER_MONTH[row.frequency ?? ""] ?? 1);
  }, 0));
}
