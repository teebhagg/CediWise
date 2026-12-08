import { createAdminClient } from "@/lib/supabase/admin";
import {
  resolveLastActiveAt,
  resolveSubscriptionStatus,
  resolveVersionStatus,
} from "@/lib/utils/user-filters";
import {
  filterAnnouncementCandidates,
  type AnnouncementCandidate,
  type AnnouncementUserFilters,
} from "./audience";

type AdminClient = ReturnType<typeof createAdminClient>;
type AuthUser = {
  id: string;
  email?: string;
  phone?: string;
  created_at: string;
  last_sign_in_at?: string;
  user_metadata?: Record<string, unknown>;
};
type DbRow = Record<string, unknown>;

type CandidatePage = {
  users: AnnouncementCandidate[];
  total: number;
};

export async function countAnnouncementAccounts(admin: AdminClient): Promise<number> {
  return (await listAllAuthUsers(admin)).length;
}

export async function searchAnnouncementCandidates(
  admin: AdminClient,
  rawSearch: string,
  page: number,
): Promise<CandidatePage> {
  const search = rawSearch.trim().toLowerCase();
  if (search.length < 3) return { users: [], total: 0 };
  if (search.length > 120) throw new Error("Search is too long");

  const users = await listAllAuthUsers(admin);
  const matched = users
    .filter((user) => userMatchesSearch(user, search))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const pageSize = 20;
  const start = (Math.max(1, page) - 1) * pageSize;
  const pageUsers = matched.slice(start, start + pageSize);
  const candidates = await hydrateAnnouncementCandidates(admin, pageUsers);

  return { users: candidates, total: matched.length };
}

export async function getAnnouncementCandidatesByIds(
  admin: AdminClient,
  userIds: string[],
): Promise<AnnouncementCandidate[]> {
  if (userIds.length === 0) return [];
  const wanted = new Set(userIds.map((id) => id.toLowerCase()));
  const users = await listAllAuthUsers(admin);
  const selected = users.filter((user) => wanted.has(user.id.toLowerCase()));
  if (selected.length !== wanted.size) {
    throw new Error("One or more selected users no longer exist");
  }
  return hydrateAnnouncementCandidates(admin, selected);
}

export async function getFilteredAnnouncementCandidates(
  admin: AdminClient,
  filters: AnnouncementUserFilters,
): Promise<AnnouncementCandidate[]> {
  const users = await listAllAuthUsers(admin);
  const candidates = await hydrateAnnouncementCandidates(admin, users);
  return filterAnnouncementCandidates(candidates, filters);
}

function userMatchesSearch(user: AuthUser, search: string) {
  const metadata = user.user_metadata ?? {};
  const name = stringValue(metadata.full_name) ?? stringValue(metadata.name) ?? "";
  return [user.id, user.email ?? "", user.phone ?? "", name]
    .some((value) => value.toLowerCase().includes(search));
}

async function listAllAuthUsers(admin: AdminClient): Promise<AuthUser[]> {
  const users: AuthUser[] = [];
  const perPage = 1_000;
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(error.message);
    const batch = (data.users ?? []) as AuthUser[];
    users.push(...batch);
    if (batch.length < perPage) return users;
  }
}

async function hydrateAnnouncementCandidates(
  admin: AdminClient,
  users: AuthUser[],
): Promise<AnnouncementCandidate[]> {
  if (users.length === 0) return [];
  const profiles = new Map<string, DbRow>();
  const subscriptions = new Map<string, DbRow>();
  const deviceRows: DbRow[] = [];
  const ids = users.map((user) => user.id);

  for (const userIds of chunks(ids, 200)) {
    const [profileResult, subscriptionResult] = await Promise.all([
      admin.from("profiles").select("id, setup_completed").in("id", userIds),
      admin.from("subscriptions").select("user_id, plan, status").in("user_id", userIds),
    ]);
    if (profileResult.error) throw new Error(profileResult.error.message);
    if (subscriptionResult.error) throw new Error(subscriptionResult.error.message);
    for (const row of (profileResult.data ?? []) as DbRow[]) {
      profiles.set(String(row.id), row);
    }
    for (const row of (subscriptionResult.data ?? []) as DbRow[]) {
      subscriptions.set(String(row.user_id), row);
    }

    for (let offset = 0; ; offset += 1_000) {
      const { data, error } = await admin
        .from("push_devices")
        .select("id, user_id, platform, app_version, is_active, last_seen_at")
        .in("user_id", userIds)
        .order("last_seen_at", { ascending: false, nullsFirst: false })
        .range(offset, offset + 999);
      if (error) throw new Error(error.message);
      const batch = (data ?? []) as DbRow[];
      deviceRows.push(...batch);
      if (batch.length < 1_000) break;
    }
  }

  const { data: versionRows, error: versionError } = await admin
    .from("app_versions")
    .select("platform, version")
    .eq("is_active", true)
    .in("platform", ["ios", "android"]);
  if (versionError) throw new Error(versionError.message);
  const activeVersions = new Map<"ios" | "android", string>();
  for (const row of (versionRows ?? []) as DbRow[]) {
    if ((row.platform === "ios" || row.platform === "android") && typeof row.version === "string") {
      activeVersions.set(row.platform, row.version);
    }
  }

  const devicesByUser = new Map<string, AnnouncementCandidate["devices"]>();
  const latestActiveDevice = new Map<string, DbRow>();
  for (const row of deviceRows) {
    const userId = String(row.user_id);
    const platform = row.platform;
    if (platform !== "ios" && platform !== "android") continue;
    const device = {
      id: String(row.id),
      active: row.is_active === true,
      platform: platform as "ios" | "android",
      appVersion: typeof row.app_version === "string" ? row.app_version : null,
    };
    const current = devicesByUser.get(userId) ?? [];
    current.push(device);
    devicesByUser.set(userId, current);
    if (device.active && !latestActiveDevice.has(userId)) {
      latestActiveDevice.set(userId, row);
    }
  }

  return users.map((user) => {
    const profile = profiles.get(user.id);
    const subscription = subscriptions.get(user.id);
    const latest = latestActiveDevice.get(user.id);
    const latestPlatform = latest?.platform === "ios" || latest?.platform === "android"
      ? latest.platform
      : null;
    const latestAppVersion = typeof latest?.app_version === "string" ? latest.app_version : null;
    const profileStatus = !profile
      ? "missing"
      : profile.setup_completed === true
        ? "complete"
        : "incomplete";
    return {
      id: user.id,
      name: stringValue(user.user_metadata?.full_name) ?? stringValue(user.user_metadata?.name) ?? null,
      email: user.email ?? null,
      phone: user.phone ?? null,
      createdAt: user.created_at,
      lastActiveAt: resolveLastActiveAt(
        latest && typeof latest.last_seen_at === "string" ? latest.last_seen_at : null,
        user.last_sign_in_at ?? null,
      ),
      profileStatus,
      tier: typeof subscription?.plan === "string" ? subscription.plan : "free",
      subscriptionStatus: resolveSubscriptionStatus(subscription),
      versionStatus: resolveVersionStatus(latestAppVersion, latestPlatform, activeVersions),
      devices: devicesByUser.get(user.id) ?? [],
    } satisfies AnnouncementCandidate;
  });
}

function chunks<T>(values: T[], size: number): T[][] {
  const output: T[][] = [];
  for (let offset = 0; offset < values.length; offset += size) {
    output.push(values.slice(offset, offset + size));
  }
  return output;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
