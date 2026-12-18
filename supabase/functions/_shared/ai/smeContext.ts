import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export type SmeTransactionRow = {
  type: "income" | "expense";
  amount: number | string;
  description: string;
  category: string;
  transaction_date: string; // YYYY-MM-DD
  vat_applicable: boolean;
  vat_amount: number | string;
};

export type SmeProfileRow = {
  business_name: string;
  business_type: string;
  vat_registered: boolean;
};

const WINDOW_DAYS = 30;
const RECENT_LIMIT = 8;
const TOP_CATEGORIES = 5;
/** Rows fetched per page from PostgREST, which caps each response at max_rows (1000). */
const SME_CONTEXT_PAGE_SIZE = 1000;
/** Upper bound on pages, so one huge ledger cannot exhaust the function. Exceeding it is an error, not a partial total. */
const SME_CONTEXT_MAX_PAGES = 50;
export const SME_CONTEXT_ROW_LIMIT = SME_CONTEXT_PAGE_SIZE * SME_CONTEXT_MAX_PAGES;

const money = (value: number) => `₵${value.toFixed(2)}`;
const num = (value: number | string) => Number(value) || 0;

function dayOffset(today: string, days: number): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/**
 * Plain-text business summary for the AI. Figures are computed here, not by the
 * model, so the assistant only restates numbers it was given.
 * `rows` must already be limited to the last 2 x WINDOW_DAYS days.
 */
export function buildSmeContextText(
  profile: SmeProfileRow | null,
  rows: SmeTransactionRow[],
  today: string,
): string {
  const currentStart = dayOffset(today, WINDOW_DAYS);
  const current = rows.filter((r) => r.transaction_date > currentStart && r.transaction_date <= today);
  const previous = rows.filter((r) => r.transaction_date > dayOffset(today, WINDOW_DAYS * 2) && r.transaction_date <= currentStart);

  const sum = (list: SmeTransactionRow[], type: "income" | "expense") =>
    list.filter((r) => r.type === type).reduce((total, r) => total + num(r.amount), 0);
  const vat = (list: SmeTransactionRow[], type: "income" | "expense") =>
    list.filter((r) => r.type === type && r.vat_applicable).reduce((total, r) => total + num(r.vat_amount), 0);

  const revenue = sum(current, "income");
  const expenses = sum(current, "expense");
  const prevRevenue = sum(previous, "income");
  const prevExpenses = sum(previous, "expense");

  const lines: string[] = [];
  lines.push(`BUSINESS CONTEXT (last ${WINDOW_DAYS} days, as of ${today})`);
  const vatRegistered = profile?.vat_registered === true;
  if (profile) {
    lines.push(
      `Business: ${profile.business_name} (${profile.business_type}); VAT registered: ${vatRegistered ? "yes" : "no"}`,
    );
  }
  lines.push(`Transactions: ${current.length}`);
  lines.push(`Revenue: ${money(revenue)} (previous ${WINDOW_DAYS} days: ${money(prevRevenue)})`);
  lines.push(`Expenses: ${money(expenses)} (previous ${WINDOW_DAYS} days: ${money(prevExpenses)})`);
  lines.push(`Profit: ${money(revenue - expenses)}`);
  // Unregistered businesses have no VAT to collect or pay, so no VAT figures are offered to the model.
  if (vatRegistered) {
    lines.push(`VAT collected on sales: ${money(vat(current, "income"))}; VAT paid on expenses: ${money(vat(current, "expense"))}`);
  } else {
    lines.push("VAT: not registered, so no VAT figures apply. Do not describe any amount as VAT collected or owed.");
  }

  const byCategory = new Map<string, number>();
  for (const r of current) {
    if (r.type !== "expense") continue;
    byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + num(r.amount));
  }
  const topCategories = [...byCategory.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP_CATEGORIES);
  if (topCategories.length) {
    lines.push("Top expense categories:");
    for (const [name, amount] of topCategories) {
      const share = expenses > 0 ? Math.round((amount / expenses) * 100) : 0;
      lines.push(`- ${name}: ${money(amount)} (${share}% of expenses)`);
    }
  }

  const recent = [...current]
    .sort((a, b) => (a.transaction_date < b.transaction_date ? 1 : -1))
    .slice(0, RECENT_LIMIT);
  if (recent.length) {
    lines.push("Most recent transactions:");
    for (const r of recent) {
      const sign = r.type === "income" ? "+" : "-";
      lines.push(`- ${r.transaction_date} ${sign}${money(num(r.amount))} ${r.category}: ${r.description}`);
    }
  }

  if (current.length === 0) {
    lines.push("No transactions recorded in this period yet.");
  }
  return lines.join("\n");
}

/** Reads the whole comparison window in pages, so totals are never built from a truncated ledger. */
async function fetchSmeTransactionRows(
  supabase: SupabaseClient,
  userId: string,
  since: string,
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let page = 0; page < SME_CONTEXT_MAX_PAGES; page += 1) {
    const from = page * SME_CONTEXT_PAGE_SIZE;
    const { data, error } = await supabase
      .from("sme_transactions")
      .select("type, amount, description, category, transaction_date, vat_applicable, vat_amount")
      .eq("user_id", userId)
      .gte("transaction_date", since)
      .order("transaction_date", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + SME_CONTEXT_PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < SME_CONTEXT_PAGE_SIZE) return rows;
  }
  throw new Error("SME ledger exceeds the context window limit; totals would be incomplete.");
}

/** Loads the business profile and recent ledger rows for one user (RLS-scoped via admin client + user_id filter). */
export async function assembleSmeContext(
  supabase: SupabaseClient,
  userId: string,
  now: Date = new Date(),
): Promise<{ text: string; cycleId: null; memoryRow: null }> {
  const today = now.toISOString().slice(0, 10);
  const since = dayOffset(today, WINDOW_DAYS * 2);
  const [profileRes, txRows] = await Promise.all([
    supabase.from("sme_profiles").select("business_name, business_type, vat_registered").eq("user_id", userId).maybeSingle(),
    fetchSmeTransactionRows(supabase, userId, since),
  ]);
  if (profileRes.error) throw profileRes.error;
  return {
    text: buildSmeContextText(
      (profileRes.data as SmeProfileRow | null) ?? null,
      txRows as SmeTransactionRow[],
      today,
    ),
    // Same shape as assembleBudgetContext so ai-chat can treat both results alike.
    cycleId: null,
    memoryRow: null,
  };
}
