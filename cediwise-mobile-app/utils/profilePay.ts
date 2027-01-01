/** How someone is paid, as saved on their profile. */
import { supabase } from "./supabase";

export type WorkType = "salaried" | "contract";
export type IncomePattern = "fixed" | "variable";
export type TaxTreatment = "payroll" | "client_withholds" | "none" | "not_sure";

export type ProfilePay = {
  work_type: WorkType;
  income_pattern: IncomePattern;
  tax_treatment: TaxTreatment | null;
  /** What someone with varying pay wants to live on each month. */
  monthly_budget_target: number | null;
  low_month_income: number | null;
};

const TREATMENTS: readonly unknown[] = ["payroll", "client_withholds", "none", "not_sure"];
const amount = (value: unknown) => (value == null || !Number.isFinite(Number(value)) ? null : Number(value));

/** Read on its own, so a backend without these columns cannot fail the other profile reads. */
export async function readProfilePay(userId: string): Promise<ProfilePay | undefined> {
  if (!supabase) return undefined;
  const { data, error } = await supabase
    .from("profiles")
    .select("work_type,income_pattern,tax_treatment,monthly_budget_target,low_month_income")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    // 42703: column missing. PGRST204: column missing from the API schema cache.
    if (error.code === "42703" || error.code === "PGRST204") return undefined;
    throw error;
  }
  if (!data) return undefined;
  const row = data as Record<string, unknown>;
  return {
    work_type: row.work_type === "contract" ? "contract" : "salaried",
    income_pattern: row.income_pattern === "variable" ? "variable" : "fixed",
    tax_treatment: TREATMENTS.includes(row.tax_treatment) ? (row.tax_treatment as TaxTreatment) : null,
    monthly_budget_target: amount(row.monthly_budget_target),
    low_month_income: amount(row.low_month_income),
  };
}

/** The monthly budget of someone whose pay varies. Null for everyone on fixed pay. */
export function variablePayTarget(pay: ProfilePay | null | undefined): number | null {
  const target = pay?.income_pattern === "variable" ? pay.monthly_budget_target : null;
  return target && target > 0 ? target : null;
}
