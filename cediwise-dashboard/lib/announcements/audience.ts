import { compareVersions, isInactiveByDays } from "@/lib/utils/user-filters";

export const MAX_ANNOUNCEMENT_GROUP_USERS = 1_000;

const USER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INACTIVE_DAY_OPTIONS = new Set([15, 30, 45, 60, 75, 90]);
const FILTER_KEYS = new Set([
  "search",
  "profileStatus",
  "tier",
  "subscriptionStatus",
  "inactiveDays",
  "versionStatus",
]);

export type AnnouncementUserFilters = {
  search?: string;
  profileStatus?: "complete" | "incomplete" | "missing";
  tier?: "free" | "budget" | "sme";
  subscriptionStatus?: "active" | "trial" | "expired" | "canceled";
  inactiveDays?: 15 | 30 | 45 | 60 | 75 | 90;
  versionStatus?: "outdated" | "current" | "unknown";
};

export type AnnouncementAudience =
  | { type: "all" }
  | { type: "outdated" }
  | { type: "selected"; userIds: string[] }
  | { type: "filters"; filters: AnnouncementUserFilters };

export type AnnouncementMessage = {
  title: string;
  body: string;
  deepLink: string | null;
};

export type AnnouncementCandidate = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  createdAt: string;
  lastActiveAt: string | null;
  profileStatus: "complete" | "incomplete" | "missing";
  tier: string;
  subscriptionStatus: string | null;
  versionStatus: "outdated" | "current" | "unknown";
  devices: Array<{
    id: string;
    active: boolean;
    platform: "ios" | "android";
    appVersion: string | null;
  }>;
};

export type CompatibleAnnouncementSnapshot = {
  candidateUserCount: number;
  recipientUserCount: number;
  eligibleDeviceCount: number;
  skippedDeviceCount: number;
  recipientUserIds: string[];
  deviceIds: string[];
};

export function normalizeAnnouncementAudience(input: unknown): AnnouncementAudience {
  if (!isRecord(input) || typeof input.type !== "string") {
    throw new Error("Choose an announcement audience");
  }

  if (input.type === "all") return { type: "all" };
  if (input.type === "outdated") return { type: "outdated" };

  if (input.type === "selected") {
    if (!Array.isArray(input.userIds)) {
      throw new Error("Selected users are required");
    }
    const userIds = normalizeUserIds(input.userIds);
    if (userIds.length === 0) throw new Error("Select at least one user");
    if (userIds.length > MAX_ANNOUNCEMENT_GROUP_USERS) {
      throw new Error("Audience exceeds the 1,000 user limit");
    }
    return { type: "selected", userIds };
  }

  if (input.type === "filters") {
    return { type: "filters", filters: normalizeAnnouncementFilters(input.filters) };
  }

  throw new Error("Unsupported announcement audience");
}

export function normalizeAnnouncementFilters(input: unknown): AnnouncementUserFilters {
  if (!isRecord(input)) throw new Error("Choose at least one audience filter");

  for (const key of Object.keys(input)) {
    if (!FILTER_KEYS.has(key)) throw new Error("Unsupported audience filter");
  }

  const filters: AnnouncementUserFilters = {};
  const search = typeof input.search === "string" ? input.search.trim() : "";
  if (input.search !== undefined && typeof input.search !== "string") {
    throw new Error("Invalid search filter");
  }
  if (search) {
    if (search.length < 3) throw new Error("Search must contain at least 3 characters");
    if (search.length > 120) throw new Error("Search is too long");
    filters.search = search;
  }

  if (input.profileStatus !== undefined && input.profileStatus !== "all") {
    if (!isOneOf(input.profileStatus, ["complete", "incomplete", "missing"])) {
      throw new Error("Unsupported audience filter");
    }
    filters.profileStatus = input.profileStatus;
  }

  if (input.tier !== undefined && input.tier !== "all") {
    if (!isOneOf(input.tier, ["free", "budget", "sme"])) {
      throw new Error("Unsupported audience filter");
    }
    filters.tier = input.tier;
  }

  if (input.subscriptionStatus !== undefined && input.subscriptionStatus !== "all") {
    if (!isOneOf(input.subscriptionStatus, ["active", "trial", "expired", "canceled"])) {
      throw new Error("Unsupported audience filter");
    }
    filters.subscriptionStatus = input.subscriptionStatus;
  }

  if (input.inactiveDays !== undefined && input.inactiveDays !== "all") {
    const value = Number(input.inactiveDays);
    if (!INACTIVE_DAY_OPTIONS.has(value)) throw new Error("Unsupported audience filter");
    filters.inactiveDays = value as NonNullable<AnnouncementUserFilters["inactiveDays"]>;
  }

  if (input.versionStatus !== undefined && input.versionStatus !== "all") {
    if (!isOneOf(input.versionStatus, ["outdated", "current", "unknown"])) {
      throw new Error("Unsupported audience filter");
    }
    filters.versionStatus = input.versionStatus;
  }

  if (Object.keys(filters).length === 0) {
    throw new Error("Choose at least one audience filter");
  }

  return filters;
}

export function normalizeAnnouncementMessage(input: unknown): AnnouncementMessage {
  if (!isRecord(input)) throw new Error("Announcement content is required");
  if (typeof input.title !== "string" || typeof input.body !== "string") {
    throw new Error("Title and body are required");
  }

  const title = input.title.trim();
  const body = input.body.trim();
  const rawDeepLink = input.deepLink == null ? "" : input.deepLink;

  if (!title || !body) throw new Error("Title and body are required");
  if (title.length > 120) throw new Error("Title must be 120 characters or fewer");
  if (body.length > 500) throw new Error("Body must be 500 characters or fewer");
  if (typeof rawDeepLink !== "string") throw new Error("Invalid deep link");

  const deepLink = rawDeepLink.trim();
  if (
    deepLink &&
    (deepLink.length > 500 ||
      !deepLink.startsWith("/") ||
      deepLink.startsWith("//") ||
      deepLink.includes("\\") ||
      /[\u0000-\u001f\u007f]/.test(deepLink))
  ) {
    throw new Error("Deep link must be a local app path");
  }

  return { title, body, deepLink: deepLink || null };
}

export function normalizeUserIds(input: unknown): string[] {
  if (!Array.isArray(input)) throw new Error("Selected users are required");
  const normalized = new Set<string>();
  for (const candidate of input) {
    if (typeof candidate !== "string" || !USER_ID_PATTERN.test(candidate)) {
      throw new Error("Invalid user ID");
    }
    normalized.add(candidate.toLowerCase());
  }
  return [...normalized].sort();
}

export function filterAnnouncementCandidates(
  candidates: AnnouncementCandidate[],
  filters: AnnouncementUserFilters,
): AnnouncementCandidate[] {
  const search = filters.search?.trim().toLowerCase();
  const matches = candidates.filter((candidate) => {
    if (
      search &&
      ![
        candidate.email,
        candidate.phone,
        candidate.name,
        candidate.id,
      ].some((value) => value?.toLowerCase().includes(search))
    ) {
      return false;
    }
    if (filters.profileStatus && candidate.profileStatus !== filters.profileStatus) return false;
    if (filters.tier && candidate.tier !== filters.tier) return false;
    if (
      filters.subscriptionStatus &&
      candidate.subscriptionStatus !== filters.subscriptionStatus
    ) {
      return false;
    }
    if (filters.versionStatus && candidate.versionStatus !== filters.versionStatus) return false;
    if (filters.inactiveDays && !isInactiveByDays(candidate.lastActiveAt, filters.inactiveDays)) {
      return false;
    }
    return true;
  });

  if (matches.length > MAX_ANNOUNCEMENT_GROUP_USERS) {
    throw new Error("Audience exceeds the 1,000 user limit");
  }

  return matches.sort((left, right) => left.id.localeCompare(right.id));
}

export function resolveCompatibleAnnouncementSnapshot(
  candidates: AnnouncementCandidate[],
  minimumAppVersion: string,
): CompatibleAnnouncementSnapshot {
  if (!/^\d+(?:\.\d+){1,3}$/.test(minimumAppVersion)) {
    throw new Error("A valid minimum app version is required for targeted announcements");
  }
  if (candidates.length > MAX_ANNOUNCEMENT_GROUP_USERS) {
    throw new Error("Audience exceeds the 1,000 user limit");
  }

  const activeDeviceIds = new Set<string>();
  const compatibleDeviceIds = new Set<string>();
  const recipientUserIds = new Set<string>();

  for (const candidate of candidates) {
    for (const device of candidate.devices) {
      if (!device.active) continue;
      activeDeviceIds.add(device.id);
      if (
        device.appVersion &&
        /^\d+(?:\.\d+){1,3}$/.test(device.appVersion) &&
        compareVersions(device.appVersion, minimumAppVersion) >= 0
      ) {
        compatibleDeviceIds.add(device.id);
        recipientUserIds.add(candidate.id);
      }
    }
  }

  return {
    candidateUserCount: candidates.length,
    recipientUserCount: recipientUserIds.size,
    eligibleDeviceCount: compatibleDeviceIds.size,
    skippedDeviceCount: activeDeviceIds.size - compatibleDeviceIds.size,
    recipientUserIds: [...recipientUserIds].sort(),
    deviceIds: [...compatibleDeviceIds].sort(),
  };
}

export function mergeAnnouncementUserSelection(
  current: string[],
  changed: string[],
  selected: boolean,
): string[] {
  const currentIds = new Set(normalizeUserIds(current));
  const changedIds = normalizeUserIds(changed);
  for (const userId of changedIds) {
    if (selected) currentIds.add(userId);
    else currentIds.delete(userId);
  }
  if (currentIds.size > MAX_ANNOUNCEMENT_GROUP_USERS) {
    throw new Error("Audience exceeds the 1,000 user limit");
  }
  return [...currentIds].sort();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<const T extends readonly string[]>(value: unknown, choices: T): value is T[number] {
  return typeof value === "string" && choices.includes(value);
}
