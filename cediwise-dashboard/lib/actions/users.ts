"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminActionUser } from "@/lib/admin-action-auth";
import { revalidatePath } from "next/cache";

export type UserWithProfile = {
  id: string;
  email: string | null;
  phone: string | null;
  name: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  lastActiveAt: string | null;
  deviceAppVersion: string | null;
  devicePlatform: "ios" | "android" | null;
  versionStatus: "outdated" | "current" | "unknown";
  profile: {
    setupCompleted: boolean;
    paydayDay: number | null;
    stableSalary: number;
    rent: number;
    sideIncome: number;
    titheRemittance: number;
    lifeStage: string | null;
    dependentsCount: number;
    incomeFrequency: string;
    spendingStyle: string | null;
    financialPriority: string | null;
  } | null;
  subscription: {
    tier: string;
    status: string;
    trialEndsAt: string | null;
    pendingTier: string | null;
    monthlyPrice: number;
  } | null;
};

export type UsersListFilters = {
  search?: string;
  profileStatus?: "all" | "complete" | "incomplete" | "missing";
  tier?: "all" | "free" | "budget" | "sme";
  subscriptionStatus?: "all" | "active" | "trial" | "trial_ended" | "expired" | "canceled";
  inactiveDays?: 15 | 30 | 45 | 60 | 75 | 90;
  versionStatus?: "all" | "outdated" | "current" | "unknown";
};

export type ListUsersResult = {
  users: UserWithProfile[];
  total: number;
  hasPrevious: boolean;
  hasNext: boolean;
  previousCursor: UsersListCursor | null;
  nextCursor: UsersListCursor | null;
  cursorRecovered?: boolean;
};

export type UsersListCursor = { createdAt: string; id: string };
export type UsersListDirection = "next" | "previous";

const USER_PAGE_SIZES = new Set([10, 20, 50, 100]);
const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_FILTERS = {
  profileStatus: new Set(["all", "complete", "incomplete", "missing"]),
  tier: new Set(["all", "free", "budget", "sme"]),
  subscriptionStatus: new Set(["all", "active", "trial", "trial_ended", "expired", "canceled"]),
  versionStatus: new Set(["all", "outdated", "current", "unknown"]),
};

type AdminUserPageResponse = ListUsersResult;

function normalizeUserFilters(filters: UsersListFilters): UsersListFilters {
  const normalized: UsersListFilters = {};
  const search = filters.search?.trim();
  if (search) {
    if (search.length < 3 || search.length > 160) {
      throw new Error("Search must contain between 3 and 160 characters.");
    }
    normalized.search = search;
  }
  for (const key of ["profileStatus", "tier", "subscriptionStatus", "versionStatus"] as const) {
    const value = filters[key];
    if (value && !(VALID_FILTERS[key] as Set<string>).has(value)) {
      throw new Error(`Invalid ${key} filter.`);
    }
    if (value && value !== "all") normalized[key] = value as never;
  }
  if (filters.inactiveDays !== undefined) {
    if (![15, 30, 45, 60, 75, 90].includes(filters.inactiveDays)) {
      throw new Error("Invalid inactivity filter.");
    }
    normalized.inactiveDays = filters.inactiveDays;
  }
  return normalized;
}

function validateUserCursor(cursor: UsersListCursor | null): UsersListCursor | null {
  if (cursor === null) return null;
  const createdAt = Date.parse(cursor.createdAt);
  if (!Number.isFinite(createdAt) || !USER_ID_PATTERN.test(cursor.id)) {
    throw new Error("Invalid user list cursor.");
  }
  // PostgreSQL timestamps can carry microseconds; keep their original text so
  // keyset boundaries are not rounded to JavaScript's millisecond precision.
  return { createdAt: cursor.createdAt, id: cursor.id };
}

export async function listUsersWithProfiles(
  perPage = 20,
  filters: UsersListFilters = {},
  cursor: UsersListCursor | null = null,
  direction: UsersListDirection = "next",
): Promise<ListUsersResult> {
  await requireAdminActionUser();
  if (!USER_PAGE_SIZES.has(perPage)) throw new Error("Invalid page size.");
  if (direction !== "next" && direction !== "previous") throw new Error("Invalid page direction.");
  const normalizedCursor = validateUserCursor(cursor);
  if (!normalizedCursor && direction === "previous") throw new Error("A previous-page cursor is required.");

  const admin = createAdminClient();
  const requestPage = (pageCursor: UsersListCursor | null, pageDirection: UsersListDirection) => admin.rpc("admin_list_users_page", {
    p_limit: perPage,
    p_cursor_created_at: pageCursor?.createdAt ?? null,
    p_cursor_id: pageCursor?.id ?? null,
    p_direction: pageDirection,
    p_filters: normalizeUserFilters(filters),
  });
  let { data, error } = await requestPage(normalizedCursor, direction);
  if (error) throw new Error(error.message);
  if (!data || typeof data !== "object" || !Array.isArray((data as AdminUserPageResponse).users)) {
    throw new Error("Could not load the user directory.");
  }
  const pageData = data as AdminUserPageResponse;
  if (normalizedCursor && pageData.users.length === 0 && pageData.total > 0) {
    ({ data, error } = await requestPage(null, "next"));
    if (error) throw new Error(error.message);
    if (!data || typeof data !== "object" || !Array.isArray((data as AdminUserPageResponse).users)) {
      throw new Error("Could not reload the first user directory page.");
    }
    return { ...(data as AdminUserPageResponse), cursorRecovered: true };
  }
  return pageData;
}

export type UserContact = Pick<UserWithProfile, "id" | "email" | "phone" | "name">;

const MAX_MATCHING_USERS = 1_000;

/** Contacts for everyone matching the current Users filters, not just one page. */
export async function listMatchingUserContacts(filters: UsersListFilters): Promise<UserContact[]> {
  await requireAdminActionUser();
  if (Object.keys(normalizeUserFilters(filters)).length === 0) {
    throw new Error("Choose at least one filter first.");
  }
  const contacts = new Map<string, UserContact>();
  let cursor: UsersListCursor | null = null;
  for (;;) {
    const result: ListUsersResult = await listUsersWithProfiles(100, filters, cursor, "next");
    if (result.total > MAX_MATCHING_USERS) {
      throw new Error("More than 1,000 people match. Add another filter.");
    }
    for (const { id, email, phone, name } of result.users) contacts.set(id, { id, email, phone, name });
    if (result.cursorRecovered || !result.hasNext || !result.nextCursor) return [...contacts.values()];
    cursor = result.nextCursor;
  }
}

export type ProfileUpdate = {
  paydayDay?: number | null;
  setupCompleted?: boolean;
  stableSalary?: number;
  rent?: number;
};

export async function updateProfile(
  userId: string,
  updates: ProfileUpdate
): Promise<{ error?: string }> {
  await requireAdminActionUser();
  const admin = createAdminClient();
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (updates.paydayDay !== undefined)
    row.payday_day =
      updates.paydayDay === null || updates.paydayDay === undefined
        ? null
        : updates.paydayDay;
  if (updates.setupCompleted !== undefined)
    row.setup_completed = updates.setupCompleted;
  if (updates.stableSalary !== undefined)
    row.stable_salary = updates.stableSalary;
  if (updates.rent !== undefined) row.rent = updates.rent;

  const payload = { id: userId, ...row };
  const { error } = await admin
    .from("profiles")
    .upsert(payload, { onConflict: "id" });

  if (error) return { error: error.message };
  revalidatePath("/users");
  revalidatePath(`/users/${userId}`);
  return {};
}
