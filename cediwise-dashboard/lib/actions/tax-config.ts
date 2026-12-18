"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { isAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import type { TaxSourceEvidence } from "@/lib/tax-source-types";

async function requireAdminUser(): Promise<{ id: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(user.id, user.email ?? undefined))) {
    throw new Error("Unauthorized");
  }
  return { id: user.id };
}

export type PAYEBracket = {
  band_width: number | null;
  rate: number;
};

export type ConfigStatus = "draft" | "active" | "superseded";

export type TaxConfigRow = {
  id: string;
  country: string;
  currency: string;
  year: number;
  status: ConfigStatus;
  bracket_period: string;
  employee_ssnit_rate: number;
  nhif_transfer_rate: number | null;
  employer_ssnit_rate: number;
  employer_tier2_rate: number;
  ssnit_monthly_cap: number;
  paye_brackets: PAYEBracket[];
  effective_from: string | null;
  rule_version: string | null;
  source_url: string | null;
  source_evidence: TaxSourceEvidence[];
  validated_at: string | null;
  validated_by: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
};

type TaxConfigInput = Pick<TaxConfigRow,
  | "country"
  | "currency"
  | "year"
  | "status"
  | "bracket_period"
  | "employee_ssnit_rate"
  | "nhif_transfer_rate"
  | "employer_ssnit_rate"
  | "employer_tier2_rate"
  | "ssnit_monthly_cap"
  | "paye_brackets"
  | "effective_from"
  | "rule_version"
  | "source_url"
> & { source_evidence?: TaxSourceEvidence[] };

function validateTaxSourceEvidence(value: unknown): string | null {
  if (value === undefined) return null;
  if (!Array.isArray(value)) return "Ghana source evidence is malformed.";
  if (value.length === 0) return null;
  if (value.length < 2 || value.length > 8) return "Ghana rules require source evidence from GRA and SSNIT.";
  const sourceHosts = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object" ||
      !["GRA PAYE", "SSNIT contribution guidance", "SSNIT public notice", "SSNIT notice PDF"].includes(entry.source_name) ||
      typeof entry.source_url !== "string" || typeof entry.retrieved_at !== "string" ||
      typeof entry.content_sha256 !== "string" || typeof entry.effective_from !== "string" ||
      !Array.isArray(entry.extracted_fields) || entry.extracted_fields.length === 0 ||
      entry.extracted_fields.length > 20 ||
      entry.extracted_fields.some((field: unknown) => typeof field !== "string" || !field.trim() || field.length > 240)) {
      return "Ghana source evidence is malformed.";
    }
    let url: URL;
    try { url = new URL(entry.source_url); } catch { return "Ghana source evidence must use official HTTPS URLs."; }
    const isOfficialHost = /^(?:[a-z0-9-]+\.)*gov\.gh$/i.test(url.hostname) || /^(?:[a-z0-9-]+\.)*ssnit\.org\.gh$/i.test(url.hostname);
    const effectiveDateMs = Date.parse(`${entry.effective_from}T00:00:00Z`);
    if (entry.source_url !== entry.source_url.trim() || url.protocol !== "https:" || url.username || url.password || url.port ||
      !isOfficialHost || !/^[a-f0-9]{64}$/i.test(entry.content_sha256) ||
      !Number.isFinite(Date.parse(entry.retrieved_at)) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(entry.effective_from) ||
      !Number.isFinite(effectiveDateMs) || new Date(effectiveDateMs).toISOString().slice(0, 10) !== entry.effective_from) {
      return "Ghana source evidence failed URL, hash, or date validation.";
    }
    sourceHosts.add(url.hostname);
  }
  if (![...sourceHosts].some((host) => /(?:^|\.)gra\.gov\.gh$/i.test(host)) ||
    ![...sourceHosts].some((host) => /(?:^|\.)ssnit\.org\.gh$/i.test(host))) {
    return "Ghana source evidence must include both GRA and SSNIT.";
  }
  return null;
}

function validateTaxConfig(input: Pick<TaxConfigRow,
  | "country"
  | "currency"
  | "employee_ssnit_rate"
  | "nhif_transfer_rate"
  | "ssnit_monthly_cap"
  | "bracket_period"
  | "paye_brackets"
  | "effective_from"
  | "rule_version"
  | "source_url"
> & { source_evidence?: TaxSourceEvidence[] }): string | null {
  if (input.country.trim().toLowerCase() !== "ghana") return null;
  if (input.currency.trim().toUpperCase() !== "GHS") {
    return "Ghana tax rules must use GHS.";
  }
  if (!("bracket_period" in input) || input.bracket_period !== "monthly") {
    return "Ghana tax rules must use monthly PAYE brackets.";
  }
  const effectiveDateMs = input.effective_from ? Date.parse(`${input.effective_from}T00:00:00Z`) : NaN;
  if (!input.effective_from || !/^\d{4}-\d{2}-\d{2}$/.test(input.effective_from) ||
    !Number.isFinite(effectiveDateMs) || new Date(effectiveDateMs).toISOString().slice(0, 10) !== input.effective_from) {
    return "Ghana rules require a valid effective date.";
  }
  if (effectiveDateMs > Date.now()) {
    return "A tax configuration cannot be activated before its effective date.";
  }
  if (!input.rule_version?.trim()) return "Ghana rules require a rule version.";
  const sourceEvidenceError = validateTaxSourceEvidence(input.source_evidence);
  if (sourceEvidenceError) return sourceEvidenceError;
  let source: URL;
  const rawSource = input.source_url ?? "";
  try {
    source = new URL(rawSource);
  } catch {
    return "Ghana rules require an official HTTPS source URL.";
  }
  const rawAuthority = rawSource.match(/^https:\/\/([^/?#]+)/i)?.[1];
  const approvedOfficialHost = /^(?:[a-z0-9-]+\.)*gov\.gh$/i.test(source.hostname) || /^([a-z0-9-]+\.)*ssnit\.org\.gh$/i.test(source.hostname);
  if (rawSource !== rawSource.trim() || source.protocol !== "https:" || source.port !== "" || rawAuthority?.includes(":") ||
    source.username !== "" || source.password !== "" || rawAuthority?.toLowerCase() !== source.hostname.toLowerCase() ||
    !approvedOfficialHost) {
    return "Ghana rules require an HTTPS GRA, SSNIT, or other official .gov.gh source.";
  }
  if (
    !Number.isFinite(input.employee_ssnit_rate) ||
    input.employee_ssnit_rate < 0 || input.employee_ssnit_rate > 1 ||
    !Number.isFinite(input.nhif_transfer_rate) ||
    (input.nhif_transfer_rate ?? -1) < 0 || (input.nhif_transfer_rate ?? 2) > 1 ||
    !Number.isFinite(input.ssnit_monthly_cap) || input.ssnit_monthly_cap <= 0
  ) {
    return "Tax rates and the SSNIT cap must be valid before publishing.";
  }
  const brackets = input.paye_brackets;
  if (!Array.isArray(brackets) || brackets.length === 0 ||
    brackets.some((band) => !band || typeof band !== "object")) {
    return "PAYE brackets must have positive widths and one final unbounded band.";
  }
  let validWidths = true;
  for (const band of brackets) {
    if (band.band_width !== null) {
      if (!Number.isFinite(band.band_width) || band.band_width <= 0) validWidths = false;
    }
  }
  if (
    brackets[brackets.length - 1]?.band_width !== null ||
    !validWidths || brackets.slice(0, -1).some((band) =>
      !Number.isFinite(band.band_width) || (band.band_width ?? 0) <= 0 ||
      !Number.isFinite(band.rate) || band.rate < 0 || band.rate > 1
    ) ||
    !Number.isFinite(brackets[brackets.length - 1]?.rate) ||
    brackets[brackets.length - 1].rate < 0 || brackets[brackets.length - 1].rate > 1 ||
    brackets.some((band, index) => index > 0 && band.rate < brackets[index - 1].rate)
  ) {
    return "PAYE brackets must have positive widths and one final unbounded band.";
  }
  return null;
}

export async function listTaxConfigs(page = 1, perPage = 20) {
  await requireAdminUser();
  const admin = createAdminClient();
  const from = (page - 1) * perPage;
  const to = from + perPage - 1;

  const { data, error, count } = await admin
    .from("tax_config")
    .select("*", { count: "exact" })
    .order("year", { ascending: false })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw new Error(error.message);
  return { data: (data ?? []) as TaxConfigRow[], total: count ?? 0 };
}

export async function createTaxConfig(params: TaxConfigInput) {
  await requireAdminUser();
  if (!params || typeof params !== "object" || typeof params.country !== "string" || typeof params.currency !== "string") {
    return { error: "A country and currency are required." };
  }
  if (params.status !== "draft") return { error: "Create a draft first, then activate it after review." };
  const sourceEvidenceError = validateTaxSourceEvidence(params.source_evidence);
  if (sourceEvidenceError) return { error: sourceEvidenceError };
  const admin = createAdminClient();

  const country = params.country.trim().toLowerCase();
  const currency = params.currency.trim().toUpperCase();
  const draft = {
    country,
    currency,
    year: params.year,
    status: "draft" as const,
    bracket_period: params.bracket_period,
    employee_ssnit_rate: params.employee_ssnit_rate,
    nhif_transfer_rate: params.nhif_transfer_rate,
    employer_ssnit_rate: params.employer_ssnit_rate,
    employer_tier2_rate: params.employer_tier2_rate,
    ssnit_monthly_cap: params.ssnit_monthly_cap,
    paye_brackets: params.paye_brackets,
    effective_from: params.effective_from,
    rule_version: params.rule_version,
    source_url: params.source_url,
    source_evidence: params.source_evidence,
  };

  const { data, error } = await admin
    .from("tax_config")
    .insert([{ ...draft, validated_at: null, validated_by: null }])
    .select()
    .single();

  if (error) return { error: error.message };

  revalidatePath("/tax-config");
  return { data: data as TaxConfigRow };
}

export async function activateTaxConfig(
  id: string,
  country: string,
  confirmedReviewed: boolean,
  expectedRevision: number,
) {
  const adminUser = await requireAdminUser();
  if (!confirmedReviewed) return { error: "Confirm that the official source and effective date were reviewed." };
  const admin = createAdminClient();

  const { data: candidate, error: candidateError } = await admin
    .from("tax_config")
    .select("*")
    .eq("id", id)
    .single();
  if (candidateError || !candidate) return { error: candidateError?.message ?? "Tax configuration not found." };
  if (candidate.country.trim().toLowerCase() !== country.trim().toLowerCase()) {
    return { error: "Country does not match this tax configuration." };
  }
  if (candidate.country !== candidate.country.trim().toLowerCase() ||
    candidate.currency !== candidate.currency.trim().toUpperCase()) {
    return { error: "Edit and save this draft once to normalize its country and currency before review." };
  }
  if (candidate.status !== "draft") return { error: "Only a draft rule can be activated. Create a draft to change a published rule." };
  if (candidate.revision !== expectedRevision) {
    return { error: "This draft changed after it was loaded. Reload and review it again before publishing." };
  }
  const validationError = validateTaxConfig(candidate as Parameters<typeof validateTaxConfig>[0]);
  if (validationError) return { error: validationError };

  const { error } = await admin.rpc("activate_tax_config_draft", {
    p_tax_config_id: id,
    p_country: candidate.country,
    p_expected_revision: expectedRevision,
    p_actor_id: adminUser.id,
  });
  if (error) return { error: error.message };

  revalidatePath("/tax-config");
  return { success: true };
}

export async function updateTaxConfig(id: string, params: Partial<TaxConfigRow>) {
  await requireAdminUser();
  if (!params || typeof params !== "object") return { error: "Invalid tax configuration update." };
  if ("source_evidence" in params) {
    const sourceEvidenceError = validateTaxSourceEvidence(params.source_evidence);
    if (sourceEvidenceError) return { error: sourceEvidenceError };
  }
  const admin = createAdminClient();

  const { data: existing, error: fetchError } = await admin
    .from("tax_config")
    .select("*")
    .eq("id", id)
    .single();
  if (fetchError || !existing) return { error: fetchError?.message ?? "Tax configuration not found." };

  if (params.status === "active" || params.status === "superseded") {
    return { error: "Use the review and activation action to publish a tax rule." };
  }
  if (!Number.isInteger(params.revision) || params.revision !== existing.revision) {
    return { error: "This draft changed after you opened it. Reload it before saving." };
  }
  if (("country" in params && typeof params.country !== "string") ||
    ("currency" in params && typeof params.currency !== "string")) {
    return { error: "Country and currency must be text values." };
  }
  const allowedFields: (keyof TaxConfigInput)[] = [
    "country", "currency", "year", "status", "bracket_period",
    "employee_ssnit_rate", "nhif_transfer_rate", "employer_ssnit_rate",
    "employer_tier2_rate", "ssnit_monthly_cap", "paye_brackets",
    "effective_from", "rule_version", "source_url", "source_evidence",
  ];
  const update = Object.fromEntries(
    allowedFields.filter((field) => field in params).map((field) => [field, params[field]])
  );
  if ("country" in update) update.country = String(update.country).trim().toLowerCase();
  if ("currency" in update) update.currency = String(update.currency).trim().toUpperCase();

  // Published versions are immutable: edits are saved as a new draft row.
  if (existing.status !== "draft") {
    const versionFields = [
      "country", "currency", "year", "bracket_period", "employee_ssnit_rate",
      "nhif_transfer_rate", "employer_ssnit_rate", "employer_tier2_rate",
      "ssnit_monthly_cap", "paye_brackets", "effective_from", "rule_version", "source_url", "source_evidence",
    ] as const;
    const version = Object.fromEntries(versionFields.map((field) => [field, field in update ? update[field] : existing[field]]));
    const { data, error } = await admin
      .from("tax_config")
      .insert([{
        ...version,
        country: String(version.country).trim().toLowerCase(),
        currency: String(version.currency).trim().toUpperCase(),
        status: "draft",
        validated_at: null,
        validated_by: null,
      }])
      .select()
      .single();
    if (error) return { error: error.message };
    revalidatePath("/tax-config");
    return { data: data as TaxConfigRow };
  }

  const { data, error } = await admin
    .from("tax_config")
    .update({
      ...update,
      status: "draft",
      validated_at: null,
      validated_by: null,
    })
    .eq("id", id)
    .eq("status", "draft")
    .eq("revision", params.revision)
    .select()
    .maybeSingle();

  if (error) return { error: error.message };
  if (!data) return { error: "This configuration is no longer a draft. Reload the tax configuration list." };

  revalidatePath("/tax-config");
  return { data: data as TaxConfigRow };
}

export async function deleteTaxConfig(id: string, expectedRevision: number) {
  await requireAdminUser();
  const admin = createAdminClient();
  const { data: row, error: readError } = await admin.from("tax_config").select("status,revision").eq("id", id).single();
  if (readError || !row) return { error: readError?.message ?? "Tax configuration not found." };
  if (row.status !== "draft") return { error: "Published tax configuration history cannot be deleted." };
  if (!Number.isInteger(expectedRevision) || row.revision !== expectedRevision) {
    return { error: "This draft changed after you opened it. Reload it before deleting." };
  }
  const { data: deleted, error } = await admin
    .from("tax_config")
    .delete()
    .eq("id", id)
    .eq("status", "draft")
    .eq("revision", expectedRevision)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!deleted) return { error: "This configuration is no longer a draft. Reload the tax configuration list." };

  revalidatePath("/tax-config");
  return { success: true };
}
