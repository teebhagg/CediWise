import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

// Isolate the corrected 2026 rule from stale schedules cached by earlier builds.
export const TAX_CONFIG_CACHE_KEY = "cediwise_global_tax_config:2026-09-01";

export type PAYEBracket = {
  band_width: number | null;
  rate: number;
};

export type TaxConfig = {
  employee_ssnit_rate: number;
  ssnit_monthly_cap: number;
  /** Share of first-tier pension contributions transferred to the NHIF; informational only. */
  nhif_transfer_rate: number;
  paye_brackets: PAYEBracket[];
};

export type TaxConfigSnapshot = {
  config: TaxConfig;
  source: "server" | "cache" | "bundled";
  ruleYear: number | null;
  ruleVersion: string | null;
  effectiveFrom: string | null;
  sourceUrl: string | null;
  validatedAt: string | null;
  serverUpdatedAt: string | null;
  fetchedAt: string | null;
};

// GRA resident PAYE schedule effective 1 September 2026.
export const GHANA_TAX_FALLBACK_2026: TaxConfig = {
  employee_ssnit_rate: 0.055,
  ssnit_monthly_cap: 69000,
  nhif_transfer_rate: 0.025,
  paye_brackets: [
    { band_width: 588, rate: 0 },
    { band_width: 80, rate: 0.05 },
    { band_width: 100, rate: 0.10 },
    { band_width: 2900, rate: 0.175 },
    { band_width: 16000, rate: 0.25 },
    { band_width: 30332, rate: 0.30 },
    { band_width: null, rate: 0.35 },
  ],
};

const TAX_CONFIG_CACHE_VERSION = 1;
type CachedTaxConfig = {
  version: typeof TAX_CONFIG_CACHE_VERSION;
  config: TaxConfig;
  ruleYear: number | null;
  ruleVersion?: string | null;
  effectiveFrom?: string | null;
  sourceUrl?: string | null;
  validatedAt?: string | null;
  serverUpdatedAt: string | null;
  fetchedAt: string;
};

let activeSnapshot: TaxConfigSnapshot | null = null;
let syncInFlight: Promise<void> | null = null;
const listeners = new Set<(snapshot: TaxConfigSnapshot) => void>();

function publishSnapshot(snapshot: TaxConfigSnapshot): void {
  activeSnapshot = snapshot;
  listeners.forEach((listener) => listener(snapshot));
}

export function subscribeTaxConfig(
  listener: (snapshot: TaxConfigSnapshot) => void,
): () => void {
  listeners.add(listener);
  if (activeSnapshot) listener(activeSnapshot);
  return () => listeners.delete(listener);
}

export function isValidTaxConfig(value: unknown): value is TaxConfig {
  if (!value || typeof value !== "object") return false;
  const config = value as Partial<TaxConfig>;
  if (
    typeof config.employee_ssnit_rate !== "number" ||
    !Number.isFinite(config.employee_ssnit_rate) ||
    config.employee_ssnit_rate < 0 ||
    config.employee_ssnit_rate > 1 ||
    typeof config.ssnit_monthly_cap !== "number" ||
    !Number.isFinite(config.ssnit_monthly_cap) ||
    config.ssnit_monthly_cap <= 0 ||
    typeof config.nhif_transfer_rate !== "number" ||
    !Number.isFinite(config.nhif_transfer_rate) ||
    config.nhif_transfer_rate < 0 ||
    config.nhif_transfer_rate > 1 ||
    !Array.isArray(config.paye_brackets) ||
    config.paye_brackets.length === 0
  ) {
    return false;
  }

  return config.paye_brackets.every((bracket, index) => {
    if (!bracket || typeof bracket !== "object") return false;
    const { band_width, rate } = bracket;
    const last = index === config.paye_brackets!.length - 1;
    return (
      typeof rate === "number" &&
      Number.isFinite(rate) &&
      rate >= 0 &&
      rate <= 1 &&
      (last
        ? band_width === null
        : typeof band_width === "number" &&
          Number.isFinite(band_width) &&
          band_width > 0) &&
      (index === 0 || rate >= config.paye_brackets![index - 1].rate)
    );
  });
}

/** A current estimate requires a source-backed server rule with complete provenance. */
export function isTaxEstimateUsable(
  snapshot: TaxConfigSnapshot,
  nowMs = Date.now(),
): boolean {
  if (
    (snapshot.source !== "server" && snapshot.source !== "cache") ||
    !isValidTaxConfig(snapshot.config) ||
    !snapshot.ruleVersion?.trim() ||
    !isOfficialGhanaSource(snapshot.sourceUrl) ||
    !snapshot.effectiveFrom ||
    !snapshot.validatedAt
  ) {
    return false;
  }

  const effectiveAt = Date.parse(snapshot.effectiveFrom);
  const validatedAt = Date.parse(snapshot.validatedAt);
  if (
    !Number.isFinite(effectiveAt) ||
    !Number.isFinite(validatedAt) ||
    effectiveAt > nowMs ||
    validatedAt > nowMs
  ) {
    return false;
  }
  // The owner-approved offline policy keeps the last validated server rule usable
  // until a newer valid rule is fetched. Its saved validation date stays visible.
  return true;
}

function isOfficialGhanaSource(value: string | null): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    const rawAuthority = value.match(/^https:\/\/([^/?#]+)/i)?.[1];
    return url.protocol === "https:" && (
      /^(?:[a-z0-9-]+[.])*gov[.]gh$/i.test(url.hostname) || /^(?:[a-z0-9-]+[.])*ssnit[.]org[.]gh$/i.test(url.hostname)
    ) && !rawAuthority?.includes(":") && rawAuthority?.toLowerCase() === url.hostname.toLowerCase();
  } catch {
    return false;
  }
}

export async function getUsableTaxConfigSnapshot(): Promise<TaxConfigSnapshot | null> {
  const snapshot = await getTaxConfigSnapshot();
  return isTaxEstimateUsable(snapshot) ? snapshot : null;
}

/**
 * Gets the current active tax config.
 * Returns the cached memory version, or falls back to storage/static.
 */
export async function getActiveTaxConfig(): Promise<TaxConfig> {
  return (await getTaxConfigSnapshot()).config;
}

/** Returns the latest validated server rule, or its durable offline copy. */
export async function getTaxConfigSnapshot(): Promise<TaxConfigSnapshot> {
  if (activeSnapshot) return activeSnapshot;

  try {
    const cached = await AsyncStorage.getItem(TAX_CONFIG_CACHE_KEY);
    // A network sync can finish while storage is resolving. Do not let its
    // older cached value replace a newer in-memory server snapshot.
    if (activeSnapshot) return activeSnapshot;
    if (cached) {
      const parsed: unknown = JSON.parse(cached);
      if (
        parsed &&
        typeof parsed === "object" &&
        "version" in parsed &&
        parsed.version === TAX_CONFIG_CACHE_VERSION &&
        "config" in parsed &&
        isValidTaxConfig(parsed.config)
      ) {
        const entry = parsed as CachedTaxConfig;
        const snapshot: TaxConfigSnapshot = {
          config: entry.config,
          source: "cache",
          ruleYear: entry.ruleYear,
          ruleVersion: entry.ruleVersion ?? null,
          effectiveFrom: entry.effectiveFrom ?? null,
          sourceUrl: entry.sourceUrl ?? null,
          validatedAt: entry.validatedAt ?? null,
          serverUpdatedAt: entry.serverUpdatedAt,
          fetchedAt: entry.fetchedAt,
        };
        if (isTaxEstimateUsable(snapshot)) {
          publishSnapshot(snapshot);
          return snapshot;
        }
      }
    }
  } catch {
    console.warn("Couldn't load saved tax rules. Using the built-in rules for now.");
  }

  if (activeSnapshot) return activeSnapshot;

  const fallback: TaxConfigSnapshot = {
    config: GHANA_TAX_FALLBACK_2026,
    source: "bundled",
    ruleYear: 2026,
    ruleVersion: null,
    effectiveFrom: null,
    sourceUrl: null,
    validatedAt: null,
    serverUpdatedAt: null,
    fetchedAt: null,
  };
  publishSnapshot(fallback);
  return fallback;
}

/**
 * Syncs the tax config from Supabase and updates the local cache.
 */
export async function syncTaxConfig(): Promise<void> {
  if (!supabase) return;
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    try {
      const { data, error } = await supabase
        .from("tax_config")
        .select("employee_ssnit_rate, ssnit_monthly_cap, nhif_transfer_rate, paye_brackets, year, updated_at, effective_from, rule_version, source_url, validated_at, bracket_period")
        .eq("country", "ghana")
        .eq("status", "active")
        .not("validated_at", "is", null)
        .not("effective_from", "is", null)
        .order("effective_from", { ascending: false, nullsFirst: false })
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      if (!data) return;
      if (data.bracket_period !== "monthly") {
        throw new Error("Active Ghana tax configuration must use monthly brackets");
      }

      const config: TaxConfig = {
        employee_ssnit_rate: data.employee_ssnit_rate,
        ssnit_monthly_cap: data.ssnit_monthly_cap,
        nhif_transfer_rate: data.nhif_transfer_rate,
        paye_brackets: data.paye_brackets as PAYEBracket[],
      };

      if (!isValidTaxConfig(config)) {
        throw new Error("Active Ghana tax configuration is malformed");
      }
      const fetchedAt = new Date().toISOString();
      const snapshot: TaxConfigSnapshot = {
        config,
        source: "server",
        ruleYear: data.year,
        ruleVersion: data.rule_version ?? null,
        effectiveFrom: data.effective_from ?? null,
        sourceUrl: data.source_url ?? null,
        validatedAt: data.validated_at ?? null,
        serverUpdatedAt: data.updated_at ?? null,
        fetchedAt,
      };
      if (!isTaxEstimateUsable(snapshot)) {
        throw new Error("Active Ghana tax configuration is missing valid verification provenance");
      }
      const cache: CachedTaxConfig = {
        version: TAX_CONFIG_CACHE_VERSION,
        config,
        ruleYear: snapshot.ruleYear,
        ruleVersion: snapshot.ruleVersion,
        effectiveFrom: snapshot.effectiveFrom,
        sourceUrl: snapshot.sourceUrl,
        validatedAt: snapshot.validatedAt,
        serverUpdatedAt: snapshot.serverUpdatedAt,
        fetchedAt,
      };
      try {
        await AsyncStorage.setItem(TAX_CONFIG_CACHE_KEY, JSON.stringify(cache));
      } catch (cacheError) {
        throw new Error(`Failed to persist active tax config: ${String(cacheError)}`);
      }
      publishSnapshot(snapshot);
    } catch {
      console.warn("Couldn't refresh tax rules. Continuing with saved rules when available.");
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}
