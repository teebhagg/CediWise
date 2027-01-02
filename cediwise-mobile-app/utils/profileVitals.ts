import AsyncStorage from "@react-native-async-storage/async-storage";
import { isValueFirstOnboardingEnabled } from "@/utils/featureFlags";
import { supabase } from "./supabase";
import type {
  LifeStage,
  IncomeFrequency,
  SpendingStyle,
  FinancialPriority,
} from "@/types/budget";
import type { Draft } from "@/components/features/vitals/types";
import { isValidBudgetSplit } from "@/components/features/vitals/resolveBudgetSplit";
import {
  getAccountOnboardingRecord,
  fetchVitalsSkippedRemote,
  retryPendingVitalsSkipSync,
  setAccountVitalsSkipped,
  writeAccountOnboardingRecordLocal,
} from "@/utils/onboardingState";
import { readProfileFields } from "./profileRead";
import { readProfilePay, type ProfilePay } from "./profilePay";

export type PersonalizationStrategy = "survival" | "balanced" | "aggressive";
export type UtilitiesMode = "general" | "precise";
export type PrimaryGoal = "emergency_fund" | "project" | "investment";

export type ProfileVitals = {
  setup_completed: boolean;
  payday_day: number | null;
  interests: string[];

  stable_salary: number;
  auto_tax: boolean;
  side_income: number;

  rent: number;
  tithe_remittance: number;
  debt_obligations: number;
  utilities_mode: UtilitiesMode;
  utilities_total: number;
  utilities_ecg: number;
  utilities_water: number;

  primary_goal: PrimaryGoal | null;

  strategy: PersonalizationStrategy | null;
  needs_pct: number | null;
  wants_pct: number | null;
  savings_pct: number | null;

  life_stage: LifeStage | null;
  spending_style: SpendingStyle | null;
  financial_priority: FinancialPriority | null;
  income_frequency: IncomeFrequency;
  dependents_count: number;
  profile_version: number;
  /** Missing until the account's backend stores how people are paid. */
  pay?: ProfilePay;
};

const STATUS_KEY_PREFIX = "@cediwise_personalization_status:";
const DRAFT_KEY_PREFIX = "@cediwise_vitals_draft:";
const VITALS_KEY_PREFIX = "@cediwise_profile_vitals:";
const POST_AUTH_REMOTE_TIMEOUT_MS = 1_500;

async function withPostAuthTimeout<T>(request: Promise<T>): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<T>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Post-login personalization check timed out")),
          POST_AUTH_REMOTE_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function statusKey(userId: string) {
  return `${STATUS_KEY_PREFIX}${userId}`;
}

export function vitalsDraftKey(userId: string) {
  return `${DRAFT_KEY_PREFIX}${userId}`;
}

function vitalsKey(userId: string) {
  return `${VITALS_KEY_PREFIX}${userId}`;
}

export type PersonalizationStatusCache = {
  setupCompleted: boolean;
  /** Whether setup has been acknowledged by the server on this account. */
  serverSetupCompleted: boolean;
  updatedAt: string; // ISO
  /** When true, user chose "Skip (use general plan)" and should not be sent to vitals again. */
  skippedVitals?: boolean;
};

export type ProfileVitalsCache = {
  vitals: ProfileVitals;
  updatedAt: string; // ISO
};

function isVitalsDraft(value: unknown): value is Draft {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const draft = value as Record<string, unknown>;
  const choices = (items: string[]) => (item: unknown) =>
    item === null || (typeof item === "string" && items.includes(item));
  const validStrings = (item: unknown) =>
    Array.isArray(item) && item.every((entry) => typeof entry === "string");
  const validCategories = (item: unknown) => {
    if (!Array.isArray(item)) return false;
    return item.every((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
      const row = entry as Record<string, unknown>;
      return typeof row.name === "string" &&
        typeof row.bucket === "string" && ["needs", "wants", "savings"].includes(row.bucket) &&
        typeof row.limit === "number" && Number.isFinite(row.limit);
    });
  };
  const validRecurring = (item: unknown) => {
    if (!Array.isArray(item)) return false;
    return item.every((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
      const row = entry as Record<string, unknown>;
      return typeof row.id === "string" && typeof row.name === "string" &&
        typeof row.bucket === "string" && ["needs", "wants"].includes(row.bucket) &&
        typeof row.amount === "string";
    });
  };
  const validSplit = (item: unknown) => {
    if (item === null) return true;
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const split = item as Record<string, unknown>;
    return isValidBudgetSplit(split);
  };

  // Drafts saved before pay questions existed have none of these.
  const optional = (item: unknown, check: (value: unknown) => boolean) => item === undefined || check(item);
  const isText = (item: unknown) => typeof item === "string";

  return optional(draft.workType, choices(["salaried", "contract"])) &&
    optional(draft.incomePattern, choices(["fixed", "variable"])) &&
    optional(draft.taxTreatment, choices(["payroll", "client_withholds", "none", "not_sure"])) &&
    optional(draft.moneyNow, isText) && optional(draft.monthlyBudget, isText) &&
    optional(draft.lowMonthIncome, isText) && optional(draft.openingPaymentId, isText) &&
    Number.isInteger(draft.step) && Number(draft.step) >= 0 && Number(draft.step) <= 2 &&
    typeof draft.stableSalary === "string" && typeof draft.autoTax === "boolean" &&
    typeof draft.paydayDay === "number" && Number.isFinite(draft.paydayDay) &&
    ["weekly", "bi_weekly", "monthly"].includes(String(draft.incomeFrequency)) &&
    choices(["student", "young_professional", "family", "retiree"])(draft.lifeStage) &&
    choices(["conservative", "moderate", "liberal"])(draft.spendingStyle) &&
    choices(["debt_payoff", "savings_growth", "lifestyle", "balanced"])(draft.financialPriority) &&
    validStrings(draft.interests) && validStrings(draft.priorityExpenses) &&
    ["smart", "balanced", "moderate", "survival", "aggressive_savings"].includes(String(draft.selectedTemplate)) &&
    validRecurring(draft.recurringExpenses) &&
    choices(["emergency_fund", "project", "investment"])(draft.goalType) &&
    typeof draft.goalAmount === "string" && typeof draft.goalTimeline === "string" &&
    typeof draft.aiSuggestionsApplied === "boolean" && validCategories(draft.aiCategories) &&
    validSplit(draft.aiBudgetSplit) &&
    (draft.customBudgetSplit === undefined || validSplit(draft.customBudgetSplit));
}

export async function readVitalsDraftCache(userId: string): Promise<Draft | null> {
  try {
    const raw = await AsyncStorage.getItem(vitalsDraftKey(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const cache = parsed as Record<string, unknown>;
    return cache.version === 1 && isVitalsDraft(cache.draft) ? cache.draft : null;
  } catch {
    return null;
  }
}

export async function writeVitalsDraftCache(userId: string, draft: Draft): Promise<void> {
  await AsyncStorage.setItem(vitalsDraftKey(userId), JSON.stringify({
    version: 1,
    updatedAt: new Date().toISOString(),
    draft,
  }));
}

export async function clearVitalsDraftCache(userId: string): Promise<void> {
  await AsyncStorage.removeItem(vitalsDraftKey(userId));
}

export async function readPersonalizationStatusCache(
  userId: string
): Promise<PersonalizationStatusCache | null> {
  try {
    const raw = await AsyncStorage.getItem(statusKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersonalizationStatusCache;
    if (typeof parsed?.setupCompleted !== "boolean") return null;
    if (typeof parsed?.updatedAt !== "string") return null;
    return {
      ...parsed,
      serverSetupCompleted:
        typeof parsed.serverSetupCompleted === "boolean"
          ? parsed.serverSetupCompleted
          : parsed.setupCompleted,
      skippedVitals: parsed.skippedVitals === true,
    };
  } catch {
    return null;
  }
}

export async function writePersonalizationStatusCache(
  userId: string,
  setupCompleted: boolean,
  options?: {
    skippedVitals?: boolean;
    serverSetupCompleted?: boolean;
    required?: boolean;
  }
): Promise<void> {
  const payload: PersonalizationStatusCache = {
    setupCompleted,
    serverSetupCompleted: options?.serverSetupCompleted ?? setupCompleted,
    updatedAt: new Date().toISOString(),
    ...(options?.skippedVitals !== undefined && {
      skippedVitals: options.skippedVitals,
    }),
  };
  try {
    await AsyncStorage.setItem(statusKey(userId), JSON.stringify(payload));
  } catch (error) {
    if (options?.required) throw error;
  }
}

export async function readProfileVitalsCache(
  userId: string
): Promise<ProfileVitalsCache | null> {
  try {
    const raw = await AsyncStorage.getItem(vitalsKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProfileVitalsCache;
    if (!parsed || typeof parsed.updatedAt !== "string") return null;
    if (!parsed.vitals || typeof parsed.vitals !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function writeProfileVitalsCache(
  userId: string,
  vitals: ProfileVitals,
  options?: { required?: boolean },
): Promise<void> {
  const payload: ProfileVitalsCache = {
    vitals,
    updatedAt: new Date().toISOString(),
  };
  try {
    await AsyncStorage.setItem(vitalsKey(userId), JSON.stringify(payload));
  } catch (error) {
    if (options?.required) throw error;
  }
}

export async function clearProfileVitalsCache(userId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(vitalsKey(userId));
  } catch {
    // ignore
  }
}

/**
 * Returns the route to send the user to after login, based on personalization status.
 * Retries once if profile row is missing (e.g. backend trigger not yet run).
 */
export async function getPostAuthRoute(
  userId: string
): Promise<"/(tabs)/(home)" | "/vitals"> {
  const cached = await readPersonalizationStatusCache(userId);
  if (cached?.setupCompleted) return "/(tabs)/(home)";

  let valueFirstOnboarding = false;
  try {
    valueFirstOnboarding = await withPostAuthTimeout(isValueFirstOnboardingEnabled(userId));
  } catch {
    // A stalled config read must not block sign-in; continue with the normal route decision.
  }
  if (valueFirstOnboarding) return "/(tabs)/(home)";
  let localOnboarding: Awaited<ReturnType<typeof getAccountOnboardingRecord>>;
  try {
    localOnboarding = await withPostAuthTimeout(getAccountOnboardingRecord(userId));
  } catch {
    // The saved account is valid, but setup state is unknown. Let Home show a
    // retryable profile-unavailable state instead of sending the user through setup.
    return "/(tabs)/(home)";
  }
  if (localOnboarding.vitalsSkippedSyncPending) {
    void retryPendingVitalsSkipSync(userId);
    if (localOnboarding.vitalsSkipped) return "/(tabs)/(home)";
  }
  try {
    const remoteSkip = localOnboarding.vitalsSkippedSyncPending
      ? null
      : await withPostAuthTimeout(fetchVitalsSkippedRemote(userId));
    if (remoteSkip === true) {
      const localRecord = await getAccountOnboardingRecord(userId);
      await writeAccountOnboardingRecordLocal({
        ...localRecord,
        vitalsSkipped: true,
        vitalsSkippedSyncPending: false,
      });
      await writePersonalizationStatusCache(userId, false, {
        skippedVitals: true,
        serverSetupCompleted: false,
      });
      return "/(tabs)/(home)";
    }
    if (remoteSkip === false && !localOnboarding.vitalsSkippedSyncPending && localOnboarding.vitalsSkipped) {
      await writeAccountOnboardingRecordLocal({
        ...localOnboarding,
        vitalsSkipped: false,
      });
      await writePersonalizationStatusCache(userId, false, {
        skippedVitals: false,
        serverSetupCompleted: false,
      });
    } else if (!localOnboarding.vitalsSkippedSyncPending && remoteSkip === null &&
      (localOnboarding.vitalsSkipped || cached?.skippedVitals)) {
      if (cached?.skippedVitals && !localOnboarding.vitalsSkipped) {
        void setAccountVitalsSkipped(userId, true);
      }
      return "/(tabs)/(home)";
    }
    if (remoteSkip === false && !localOnboarding.vitalsSkippedSyncPending && cached?.skippedVitals) {
      await writePersonalizationStatusCache(userId, false, {
        skippedVitals: false,
        serverSetupCompleted: false,
      });
    }
  } catch {
    // Fall through to the account's local setup/profile state.
    if (!localOnboarding.vitalsSkippedSyncPending &&
      (localOnboarding.vitalsSkipped || cached?.skippedVitals)) {
      if (cached?.skippedVitals && !localOnboarding.vitalsSkipped) {
        void setAccountVitalsSkipped(userId, true);
      }
      return "/(tabs)/(home)";
    }
  }
  const retryDelayMs = 800;
  for (let attempt = 0; attempt <= 1; attempt++) {
    try {
      const status = await withPostAuthTimeout(fetchPersonalizationStatusRemote(userId));
      await writePersonalizationStatusCache(userId, status.setupCompleted, {
        serverSetupCompleted: status.setupCompleted,
      });
      return status.setupCompleted ? "/(tabs)/(home)" : "/vitals";
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, retryDelayMs));
        continue;
      }
      // A failed read is not evidence that this is a new user. Home can keep
      // the session available and offer a profile refresh when connectivity returns.
      return "/(tabs)/(home)";
    }
  }
  return "/vitals";
}

export async function fetchPersonalizationStatusRemote(
  userId: string
): Promise<{
  exists: boolean;
  setupCompleted: boolean;
}> {
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await readProfileFields(userId, ["setup_completed"]);

  if (error) throw error;
  if (!data) return { exists: false, setupCompleted: false };
  return { exists: true, setupCompleted: !!(data as any).setup_completed };
}

export async function fetchProfileVitalsRemote(
  userId: string
): Promise<ProfileVitals | null> {
  if (!supabase) throw new Error("Supabase not configured");
  const payRead = readProfilePay(userId);
  payRead.catch(() => undefined); // Handled below; the other read may fail first.
  const { data, error } = await readProfileFields(userId, ["setup_completed", "payday_day", "interests", "stable_salary", "auto_tax", "side_income", "rent", "tithe_remittance", "debt_obligations", "utilities_mode", "utilities_total", "utilities_ecg", "utilities_water", "primary_goal", "strategy", "needs_pct", "wants_pct", "savings_pct", "life_stage", "spending_style", "financial_priority", "income_frequency", "dependents_count", "profile_version"]);

  if (error) throw error;
  if (!data) {
    // A signed-out request also finds no row, so only a matching session proves there is none.
    const { data: auth } = await supabase.auth.getSession();
    if (auth.session?.user.id !== userId) throw new Error("Profile session is unavailable");
    return null;
  }

  const interests = Array.isArray((data as any).interests)
    ? ((data as any).interests as string[]).filter((x) => typeof x === "string")
    : [];

  return {
    setup_completed: !!(data as any).setup_completed,
    payday_day:
      typeof (data as any).payday_day === "number"
        ? (data as any).payday_day
        : null,
    interests,

    stable_salary: Number((data as any).stable_salary ?? 0) || 0,
    auto_tax: !!(data as any).auto_tax,
    side_income: Number((data as any).side_income ?? 0) || 0,

    rent: Number((data as any).rent ?? 0) || 0,
    tithe_remittance: Number((data as any).tithe_remittance ?? 0) || 0,
    debt_obligations: Number((data as any).debt_obligations ?? 0) || 0,
    utilities_mode:
      (data as any).utilities_mode === "precise" ? "precise" : "general",
    utilities_total: Number((data as any).utilities_total ?? 0) || 0,
    utilities_ecg: Number((data as any).utilities_ecg ?? 0) || 0,
    utilities_water: Number((data as any).utilities_water ?? 0) || 0,

    primary_goal:
      (data as any).primary_goal === "emergency_fund" ||
      (data as any).primary_goal === "project" ||
      (data as any).primary_goal === "investment"
        ? ((data as any).primary_goal as PrimaryGoal)
        : null,

    strategy:
      (data as any).strategy === "survival" ||
      (data as any).strategy === "balanced" ||
      (data as any).strategy === "aggressive"
        ? ((data as any).strategy as PersonalizationStrategy)
        : null,
    needs_pct:
      typeof (data as any).needs_pct === "number"
        ? (data as any).needs_pct
        : null,
    wants_pct:
      typeof (data as any).wants_pct === "number"
        ? (data as any).wants_pct
        : null,
    savings_pct:
      typeof (data as any).savings_pct === "number"
        ? (data as any).savings_pct
        : null,

    life_stage:
      (data as any).life_stage === "student" ||
      (data as any).life_stage === "young_professional" ||
      (data as any).life_stage === "family" ||
      (data as any).life_stage === "retiree"
        ? ((data as any).life_stage as LifeStage)
        : null,
    spending_style:
      (data as any).spending_style === "conservative" ||
      (data as any).spending_style === "moderate" ||
      (data as any).spending_style === "liberal"
        ? ((data as any).spending_style as SpendingStyle)
        : null,
    financial_priority:
      (data as any).financial_priority === "debt_payoff" ||
      (data as any).financial_priority === "savings_growth" ||
      (data as any).financial_priority === "lifestyle" ||
      (data as any).financial_priority === "balanced"
        ? ((data as any).financial_priority as FinancialPriority)
        : null,
    income_frequency:
      (data as any).income_frequency === "weekly" ||
      (data as any).income_frequency === "bi_weekly" ||
      (data as any).income_frequency === "monthly"
        ? ((data as any).income_frequency as IncomeFrequency)
        : "monthly",
    dependents_count:
      typeof (data as any).dependents_count === "number"
        ? (data as any).dependents_count
        : 0,
    profile_version:
      typeof (data as any).profile_version === "number"
        ? (data as any).profile_version
        : 0,
    pay: await payRead,
  };
}
