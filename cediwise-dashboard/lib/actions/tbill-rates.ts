"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { parseTbillRateInput } from "@/lib/tbillRateValidation";

const MAX_RATE_PAGE = 10_000;
const MAX_RATE_PAGE_SIZE = 100;

async function requireAdminUser(): Promise<{ id: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(user.id, user.email ?? undefined))) {
    throw new Error("Unauthorized");
  }
  return { id: user.id };
}

export type TbillRateRow = {
  id: string;
  tenor: string;
  rate: number;
  fetched_at: string;
  source_snapshot_id: string | null;
  source_name: string | null;
  source_url: string | null;
  issue_date: string | null;
  rate_basis: string | null;
};

export type ListTbillRatesResult = { data: TbillRateRow[]; total: number };

export async function listTbillRates(
  page = 1,
  perPage = 20
): Promise<ListTbillRatesResult> {
  await requireAdminUser();
  if (!Number.isSafeInteger(page) || page < 1 || page > MAX_RATE_PAGE ||
    !Number.isSafeInteger(perPage) || perPage < 1 || perPage > MAX_RATE_PAGE_SIZE) {
    throw new Error("Invalid pagination.");
  }
  const from = (page - 1) * perPage;
  const to = from + perPage - 1;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) {
    throw new Error("Invalid pagination.");
  }
  const admin = createAdminClient();
  const { data, error, count } = await admin
    .from("live_tbill_rates")
    .select("*", { count: "exact" })
    .order("fetched_at", { ascending: false })
    .range(from, to);
  if (error) throw new Error(error.message);
  const total = count ?? (data ?? []).length;
  return { data: (data ?? []) as TbillRateRow[], total };
}

export async function createTbillRate(
  input: unknown,
): Promise<{ error?: string }> {
  await requireAdminUser();
  const validation = parseTbillRateInput(input);
  if (!validation.ok) return { error: validation.error };
  const value = validation.value;

  const admin = createAdminClient();
  const { error } = await admin.from("live_tbill_rates").insert({
    tenor: value.tenor,
    rate: value.rate,
    fetched_at: new Date().toISOString(),
    source_snapshot_id: null,
    source_name: "Bank of Ghana",
    source_url: value.sourceUrl,
    issue_date: value.issueDate,
    rate_basis: "interest_rate",
  });
  if (error) return { error: "Could not save the T-Bill rate. Check the values and try again." };
  revalidatePath("/learning-data");
  revalidatePath("/learning-data/tbill-rates");
  return {};
}
