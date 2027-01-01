"use server";

import { targetedPushMinimumVersion } from "@/lib/announcements/targeting";
import { RECEIPT_MAX_AGE_MS, RECEIPT_MIN_AGE_MS } from "../../../supabase/functions/_shared/announcement-delivery";
import { createHash, createHmac } from "node:crypto";
import { isAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import {
  normalizeAnnouncementAudience,
  normalizeAnnouncementMessage,
  normalizeUserIds,
  resolveCompatibleAnnouncementSnapshot,
  type AnnouncementAudience,
  type AnnouncementUserFilters,
} from "@/lib/announcements/audience";
import {
  countAnnouncementAccounts,
  getAnnouncementCandidatesByIds,
  getFilteredAnnouncementCandidates,
  searchAnnouncementCandidates,
} from "@/lib/announcements/audience-data";
import type { AnnouncementCandidate } from "@/lib/announcements/audience";

export type AnnouncementCampaignRow = {
  id: string;
  title: string;
  body: string;
  deep_link: string | null;
  audience_type: string;
  target_user_id: string | null;
  status: "draft" | "queued" | "sending" | "sent" | "partial" | "failed" | "unknown";
  sent_at: string | null;
  attempted_count: number;
  success_count: number;
  failure_count: number;
  recipient_user_count: number;
  eligible_device_count: number;
  excluded_user_count: number;
  excluded_device_count: number;
  skipped_count: number;
  unknown_count: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
};

export async function listAnnouncementCampaigns(
  page = 1,
  perPage = 20
): Promise<{ data: AnnouncementCampaignRow[]; total: number }> {
  await requireAdminUser();
  const admin = createAdminClient();
  const safePage = Number.isSafeInteger(page) ? Math.max(1, page) : 1;
  const safePerPage = Number.isSafeInteger(perPage) ? Math.min(100, Math.max(1, perPage)) : 20;
  const from = (safePage - 1) * safePerPage;
  const to = from + safePerPage - 1;

  const { data, error, count } = await admin
    .from("announcement_campaigns")
    .select(
      "id, title, body, deep_link, audience_type, target_user_id, status, sent_at, attempted_count, success_count, failure_count, recipient_user_count, eligible_device_count, excluded_user_count, excluded_device_count, skipped_count, unknown_count, error_message, created_at, updated_at",
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Partial<AnnouncementCampaignRow>[];
  return {
    data: rows.map((r) => ({
      ...r,
      audience_type: r.audience_type ?? "all",
      target_user_id: r.target_user_id ?? null,
      recipient_user_count: r.recipient_user_count ?? 0,
      eligible_device_count: r.eligible_device_count ?? 0,
      excluded_user_count: r.excluded_user_count ?? 0,
      excluded_device_count: r.excluded_device_count ?? 0,
      skipped_count: r.skipped_count ?? 0,
      unknown_count: r.unknown_count ?? 0,
    })) as AnnouncementCampaignRow[],
    total: count ?? rows.length,
  };
}

async function requireAdminUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Unauthorized");
  }

  const admin = await isAdmin(user.id, user.email ?? undefined);
  if (!admin) {
    throw new Error("Unauthorized");
  }

  return user;
}

export type AnnouncementAudienceSearchResult = {
  users: Array<{
    id: string;
    label: string;
    contactHint: string;
    activeDeviceCount: number;
    compatibleDeviceCount: number;
  }>;
  total: number;
};

/** An update reminder sent in the last week, so people are not nagged twice. */
export type RecentReminder = { campaignId: string; sentAt: string; attemptedCount: number; unfinished: boolean };

type PreviewAudienceType = "all" | "selected_group" | "outdated_devices";

export type AnnouncementPreview = {
  campaignId: string | null;
  audienceType: PreviewAudienceType;
  candidateUserCount: number;
  recipientUserCount: number;
  eligibleDeviceCount: number;
  excludedUserCount: number;
  excludedDeviceCount: number;
  minimumAppVersion: string | null;
  expiresAt: string | null;
  canConfirm: boolean;
  warning?: string;
  recentReminder?: RecentReminder;
};

export type AnnouncementPreviewAudience = {
  items: Array<{
    userId: string;
    label: string;
    contactHint: string;
    eligibleForInbox: boolean;
    eligibleDeviceCount: number;
    excludedDeviceCount: number;
  }>;
  total: number;
  page: number;
  perPage: number;
};

export async function searchAnnouncementUsers(
  query: string,
  page = 1,
): Promise<AnnouncementAudienceSearchResult> {
  await requireAdminUser();
  const { minimumAppVersion } = requireTargetedPushReady();
  const search = typeof query === "string" ? query.trim() : "";
  if (search.length < 3) return { users: [], total: 0 };
  const admin = createAdminClient();
  const result = await searchAnnouncementCandidates(admin, search, page);
  return {
    total: result.total,
    users: result.users.map((candidate) => {
      const snapshot = resolveCompatibleAnnouncementSnapshot([candidate], minimumAppVersion);
      const activeDeviceCount = candidate.devices.filter((device) => device.active).length;
      return {
        id: candidate.id,
        label: candidate.name?.trim() || `User ${candidate.id.slice(0, 8)}`,
        contactHint: maskContact(candidate.email ?? candidate.phone),
        activeDeviceCount,
        compatibleDeviceCount: snapshot.eligibleDeviceCount,
      };
    }),
  };
}

export async function previewAnnouncementCampaign(input: {
  title: string;
  body: string;
  deepLink?: string | null;
  audience: unknown;
  idempotencyKey: string;
}): Promise<AnnouncementPreview> {
  const user = await requireAdminUser();
  if (process.env.ENABLE_ADMIN_ANNOUNCEMENTS === "false") {
    throw new Error("Announcements are disabled by configuration");
  }
  const message = normalizeAnnouncementMessage(input);
  const audience = normalizeAnnouncementAudience(input.audience);
  const idempotencyKey = normalizeUuid(input.idempotencyKey, "Invalid preview key");
  const admin = createAdminClient();

  const audienceType: PreviewAudienceType =
    audience.type === "all" ? "all" : audience.type === "outdated" ? "outdated_devices" : "selected_group";
  const targetUserId: string | null = null;
  let candidateUserIds: string[] | null = null;
  let deviceIds: string[] | null = null;
  let candidateDetails: Array<{
    userId: string;
    displayLabel: string;
    contactHint: string;
  }> | null = null;
  const audienceFilter: AnnouncementUserFilters | null = audience.type === "filters" ? audience.filters : null;
  let skippedDeviceCount = 0;
  let minimumAppVersion: string | null = null;
  let candidateUserCount = 0;
  const recentReminder = audienceType === "outdated_devices" ? await findRecentReminder(admin) : undefined;
  const signingKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!signingKey) throw new Error("Missing server campaign signing configuration");
  const requestHash = createHmac("sha256", signingKey)
    .update(JSON.stringify({
      title: message.title,
      body: message.body,
      deepLink: message.deepLink,
      audienceType,
      selectedUserIds: audience.type === "selected" ? normalizeUserIds(audience.userIds) : null,
      audienceFilter,
    }))
    .digest("hex");

  const { data: existingRequest, error: previewLookupError } = await admin
    .from("announcement_campaign_idempotency")
    .select("campaign_id,request_hash")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (previewLookupError) throw new Error(previewLookupError.message);
  if (existingRequest) {
    if (existingRequest.request_hash !== requestHash) {
      throw new Error("This preview key is already bound to different content. Create a new preview.");
    }
    if (!existingRequest.campaign_id) {
      throw new Error("This preview belongs to a deleted campaign. Create a fresh preview.");
    }
    const { data: existingPreview, error: campaignLookupError } = await admin
      .from("announcement_campaigns")
      .select("id,audience_type,status,preview_expires_at,candidate_user_count,recipient_user_count,eligible_device_count,excluded_user_count,excluded_device_count,request_hash")
      .eq("id", existingRequest.campaign_id)
      .maybeSingle();
    if (campaignLookupError) throw new Error(campaignLookupError.message);
    if (!existingPreview) {
      throw new Error("This preview belongs to a deleted campaign. Create a fresh preview.");
    }
    const expiresAt = typeof existingPreview.preview_expires_at === "string"
      ? existingPreview.preview_expires_at
      : null;
    const canConfirm = existingPreview.status === "draft" &&
      !!expiresAt && Date.parse(expiresAt) > Date.now() &&
      Number(existingPreview.eligible_device_count ?? 0) > 0;
    return {
      campaignId: existingPreview.id,
      audienceType,
      candidateUserCount: Number(existingPreview.candidate_user_count ?? 0),
      recipientUserCount: Number(existingPreview.recipient_user_count ?? 0),
      eligibleDeviceCount: Number(existingPreview.eligible_device_count ?? 0),
      excludedUserCount: Number(existingPreview.excluded_user_count ?? 0),
      excludedDeviceCount: Number(existingPreview.excluded_device_count ?? 0),
      minimumAppVersion: audienceType === "selected_group" ? requireTargetedPushReady().minimumAppVersion : null,
      expiresAt,
      canConfirm,
      recentReminder,
      ...(!canConfirm ? { warning: "This preview has expired or was already confirmed. Create a fresh preview before sending." } : {}),
    };
  }

  if (audience.type === "selected" || audience.type === "filters") {
    const targeted = requireTargetedPushReady();
    minimumAppVersion = targeted.minimumAppVersion;
    const candidates = await getCandidatesForAudience(admin, audience);
    if (candidates.length === 0) {
      throw new Error(
        audience.type === "filters"
          ? "No users match these filters"
          : "Select at least one user",
      );
    }
    candidateUserIds = candidates.map((candidate) => candidate.id).sort();
    candidateUserCount = candidateUserIds.length;
    candidateDetails = candidates.map((candidate) => ({
      userId: candidate.id,
      displayLabel: candidate.name?.trim() || `User ${candidate.id.slice(0, 8)}`,
      contactHint: maskContact(candidate.email ?? candidate.phone),
    }));
    if (candidateUserIds.length > 1_000) {
      throw new Error("Audience exceeds the 1,000 user limit");
    }
    const snapshot = resolveCompatibleAnnouncementSnapshot(candidates, minimumAppVersion);
    deviceIds = snapshot.deviceIds;
    skippedDeviceCount = candidates.reduce(
      (count, candidate) => count + candidate.devices.length,
      0,
    ) - snapshot.eligibleDeviceCount;
    if (snapshot.eligibleDeviceCount === 0) {
      return {
        campaignId: null,
        audienceType,
        candidateUserCount: snapshot.candidateUserCount,
        recipientUserCount: 0,
        eligibleDeviceCount: 0,
        excludedUserCount: snapshot.candidateUserCount,
        excludedDeviceCount: skippedDeviceCount,
        minimumAppVersion,
        expiresAt: null,
        canConfirm: false,
        warning: "No selected users have an active device on the required app version.",
      };
    }
  } else if (audience.type === "all") {
    candidateUserCount = await countAnnouncementAccounts(admin);
  }

  const { data, error } = await admin.rpc("create_announcement_campaign_snapshot", {
    p_title: message.title,
    p_body: message.body,
    p_deep_link: message.deepLink,
    p_audience_type: audienceType,
    p_target_user_id: targetUserId,
    p_candidate_user_count: candidateUserCount,
    p_candidate_user_ids: candidateUserIds,
    p_push_device_ids: deviceIds,
    p_candidate_details: candidateDetails,
    p_created_by: user.id,
    p_idempotency_key: idempotencyKey,
    p_request_hash: requestHash,
  });
  if (error) throw new Error(error.message);

  const row = Array.isArray(data) ? data[0] as Record<string, unknown> | undefined : undefined;
  if (!row || typeof row.campaign_id !== "string") {
    throw new Error("Campaign preview could not be created");
  }
  const eligibleDeviceCount = Number(row.eligible_device_count ?? 0);
  candidateUserCount = Number(row.candidate_user_count ?? candidateUserCount);
  const recipientUserCount = Number(row.recipient_user_count ?? 0);
  const excludedUserCount = Number(row.excluded_user_count ?? 0);
  const excludedDeviceCount = Number(row.excluded_device_count ?? skippedDeviceCount);

  if (eligibleDeviceCount === 0) {
    await admin
      .from("announcement_campaigns")
      .delete()
      .eq("id", row.campaign_id)
      .eq("status", "draft");
    return {
      campaignId: null,
      audienceType,
      candidateUserCount,
      recipientUserCount,
      eligibleDeviceCount,
      excludedUserCount,
      excludedDeviceCount,
      minimumAppVersion,
      expiresAt: null,
      canConfirm: false,
      warning: audienceType === "outdated_devices"
        ? "No active device is on an older app version."
        : "No users have an active registered device for push notifications.",
    };
  }

  return {
    campaignId: row.campaign_id,
    audienceType,
    candidateUserCount,
    recipientUserCount,
    eligibleDeviceCount,
    excludedUserCount,
    excludedDeviceCount,
    minimumAppVersion,
    expiresAt: typeof row.preview_expires_at === "string" ? row.preview_expires_at : null,
    canConfirm: true,
    recentReminder,
  };
}

async function findRecentReminder(admin: ReturnType<typeof createAdminClient>): Promise<RecentReminder | undefined> {
  const { data, error } = await admin
    .from("announcement_campaigns")
    .select("id,status,queued_at,attempted_count,eligible_device_count,skipped_count")
    .eq("audience_type", "outdated_devices")
    .neq("status", "draft")
    .gte("queued_at", new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString())
    .order("queued_at", { ascending: false });
  if (error) throw new Error(error.message);
  for (const campaign of data ?? []) {
    const attemptedCount = Number(campaign.attempted_count ?? 0);
    const unfinished = attemptedCount + Number(campaign.skipped_count ?? 0) < Number(campaign.eligible_device_count ?? 0);
    // A reminder that reached nobody, such as one sent without a push token, is no reason to wait.
    if (attemptedCount > 0 || unfinished) return { campaignId: campaign.id, sentAt: campaign.queued_at, attemptedCount, unfinished };
  }
  return undefined;
}

export async function getAnnouncementPreviewAudience(
  campaignId: string,
  page = 1,
  perPage = 20,
): Promise<AnnouncementPreviewAudience> {
  await requireAdminUser();
  const id = normalizeUuid(campaignId, "Invalid campaign id");
  const safePage = Math.max(1, Math.trunc(page) || 1);
  const safePerPage = Math.min(50, Math.max(1, Math.trunc(perPage) || 20));
  const admin = createAdminClient();
  const { data: campaign, error: campaignError } = await admin
    .from("announcement_campaigns")
    .select("id,audience_type,status")
    .eq("id", id)
    .maybeSingle();
  if (campaignError) throw new Error(campaignError.message);
  if (!campaign || campaign.audience_type !== "selected_group" || campaign.status !== "draft") {
    throw new Error("A pending selected-group preview was not found");
  }

  const from = (safePage - 1) * safePerPage;
  const { data, error, count } = await admin
    .from("announcement_campaign_recipients")
    .select(
      "user_id,display_label,contact_hint,is_eligible_for_inbox,eligible_device_count,excluded_device_count",
      { count: "exact" },
    )
    .eq("campaign_id", id)
    .order("user_id", { ascending: true })
    .range(from, from + safePerPage - 1);
  if (error) throw new Error(error.message);

  return {
    items: (data ?? []).map((row) => ({
      userId: row.user_id,
      label: row.display_label || `User ${row.user_id.slice(0, 8)}`,
      contactHint: row.contact_hint || "No contact details",
      eligibleForInbox: row.is_eligible_for_inbox,
      eligibleDeviceCount: row.eligible_device_count,
      excludedDeviceCount: row.excluded_device_count,
    })),
    total: count ?? data?.length ?? 0,
    page: safePage,
    perPage: safePerPage,
  };
}

export async function confirmAnnouncementCampaign(campaignId: string): Promise<SendAnnouncementResult> {
  await requireAdminUser();
  if (process.env.ENABLE_ADMIN_ANNOUNCEMENTS === "false") {
    return failedSendResult("", "Announcements are disabled by configuration");
  }
  const id = normalizeUuid(campaignId, "Invalid campaign id");
  const admin = createAdminClient();
  const { data: campaign, error } = await admin
    .from("announcement_campaigns")
    .select("id, audience_type, status, preview_expires_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!campaign) throw new Error("Campaign preview was not found");

  if (campaign.audience_type === "selected_group") {
    requireTargetedPushReady();
  }
  if (campaign.status === "draft") {
    if (!campaign.preview_expires_at || Date.parse(campaign.preview_expires_at) <= Date.now()) {
      return {
        ...failedSendResult(id, "This preview expired."),
        previewInvalidated: true,
      };
    }
    const { data: queuedCampaign, error: queueError } = await admin
      .from("announcement_campaigns")
      .update({ status: "queued", queued_at: new Date().toISOString(), error_message: null })
      .eq("id", id)
      .eq("status", "draft")
      .gt("preview_expires_at", new Date().toISOString())
      .select("id")
      .maybeSingle();
    if (queueError) throw new Error(queueError.message);
    if (!queuedCampaign) {
      const { data: current } = await admin
        .from("announcement_campaigns")
        .select("status")
        .eq("id", id)
        .maybeSingle();
      if (current?.status !== "queued") {
        return {
          ...failedSendResult(id, "This preview is no longer ready to send."),
          previewInvalidated: true,
        };
      }
    }
  } else if (campaign.status !== "queued") {
    return { ...failedSendResult(id, undefined), status: campaign.status };
  }

  return dispatchQueuedCampaign(id, admin);
}

export async function resumeAnnouncementCampaign(campaignId: string): Promise<SendAnnouncementResult> {
  await requireAdminUser();
  if (process.env.ENABLE_ADMIN_ANNOUNCEMENTS === "false") {
    return failedSendResult("", "Announcements are disabled by configuration");
  }
  const id = normalizeUuid(campaignId, "Invalid campaign id");
  const admin = createAdminClient();
  const { data: campaign, error } = await admin
    .from("announcement_campaigns")
    .select("id,audience_type,status,updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!campaign) throw new Error("Campaign was not found");
  if (campaign.audience_type === "selected_group") requireTargetedPushReady();
  const staleSending = campaign.status === "sending" && Date.now() - Date.parse(campaign.updated_at) > 15 * 60 * 1000;
  if (!["queued", "partial", "unknown", "failed"].includes(campaign.status) && !staleSending) {
    return failedSendResult(id, "Only unsent pending devices can be resumed");
  }

  const { count, error: countError } = await admin
    .from("announcement_deliveries")
    .select("id", { count: "exact", head: true })
    .eq("campaign_id", id)
    .eq("status", "pending");
  if (countError) throw new Error(countError.message);
  if (!count && !staleSending) return failedSendResult(id, "This campaign has no unsent pending devices");

  if (staleSending) {
    const recovered = await dispatchQueuedCampaign(id, admin);
    if (!count) return recovered;
    const { data: current, error: currentError } = await admin
      .from("announcement_campaigns")
      .select("status,updated_at")
      .eq("id", id)
      .maybeSingle();
    if (currentError) throw new Error(currentError.message);
    if (current?.status !== "partial") return recovered;
    const { data: queued, error: queueError } = await admin
      .from("announcement_campaigns")
      .update({ status: "queued", error_message: null })
      .eq("id", id)
      .eq("status", "partial")
      .eq("updated_at", current.updated_at)
      .select("id")
      .maybeSingle();
    if (queueError) throw new Error(queueError.message);
    return queued ? dispatchQueuedCampaign(id, admin) : recovered;
  }

  if (campaign.status !== "queued" && !staleSending) {
    const { error: queueError } = await admin
      .from("announcement_campaigns")
      .update({ status: "queued", error_message: null })
      .eq("id", id)
      .in("status", ["partial", "unknown", "failed"]);
    if (queueError) throw new Error(queueError.message);
  }
  return dispatchQueuedCampaign(id, admin);
}

export type AnnouncementDeliveryReport = {
  campaign: Pick<
    AnnouncementCampaignRow,
    | "id"
    | "title"
    | "audience_type"
    | "status"
    | "recipient_user_count"
    | "eligible_device_count"
    | "excluded_user_count"
    | "excluded_device_count"
    | "attempted_count"
    | "success_count"
    | "failure_count"
    | "skipped_count"
    | "unknown_count"
    | "sent_at"
    | "updated_at"
  >;
  deliveries: Array<{
    id: string;
    userReference: string;
    platform: "ios" | "android" | "unknown";
    appVersion: string | null;
    status: string;
    providerTicketId: string | null;
    errorCode: string | null;
    receiptStatus: "ok" | "error" | null;
    receiptErrorCode: string | null;
    attemptCount: number;
    updatedAt: string;
  }>;
  total: number;
  pendingCount: number;
  receipts: { ok: number; failed: number; ready: number };
  recoverableStaleSending: boolean;
  page: number;
  perPage: number;
};

export async function getAnnouncementDeliveryReport(
  campaignId: string,
  page = 1,
  perPage = 50,
): Promise<AnnouncementDeliveryReport> {
  await requireAdminUser();
  const id = normalizeUuid(campaignId, "Invalid campaign id");
  const safePage = Math.max(1, Math.trunc(page) || 1);
  const safePerPage = Math.min(100, Math.max(1, Math.trunc(perPage) || 50));
  const admin = createAdminClient();
  const { data: campaign, error: campaignError } = await admin
    .from("announcement_campaigns")
    .select("id,title,audience_type,status,recipient_user_count,eligible_device_count,excluded_user_count,excluded_device_count,attempted_count,success_count,failure_count,skipped_count,unknown_count,sent_at,updated_at")
    .eq("id", id)
    .maybeSingle();
  if (campaignError) throw new Error(campaignError.message);
  if (!campaign) throw new Error("Campaign was not found");

  const from = (safePage - 1) * safePerPage;
  const { data, error, count } = await admin
    .from("announcement_deliveries")
    .select(
      "id,push_device_id,status,provider_ticket_id,error_code,receipt_status,receipt_error_code,attempt_count,updated_at,push_devices(user_id,platform,app_version)",
      { count: "exact" },
    )
    .eq("campaign_id", id)
    .order("created_at", { ascending: true })
    .range(from, from + safePerPage - 1);
  if (error) throw new Error(error.message);

  const { count: pendingCount, error: pendingError } = await admin
    .from("announcement_deliveries")
    .select("id", { count: "exact", head: true })
    .eq("campaign_id", id)
    .eq("status", "pending");
  if (pendingError) throw new Error(pendingError.message);

  const countDeliveries = () =>
    admin.from("announcement_deliveries").select("id", { count: "exact", head: true }).eq("campaign_id", id);
  const receiptCounts = await Promise.all([
    countDeliveries().eq("receipt_status", "ok"),
    countDeliveries().eq("receipt_status", "error"),
    countDeliveries().eq("status", "accepted").is("receipt_status", null).not("provider_ticket_id", "is", null)
      .gte("updated_at", new Date(Date.now() - RECEIPT_MAX_AGE_MS).toISOString())
      .lte("updated_at", new Date(Date.now() - RECEIPT_MIN_AGE_MS).toISOString()),
  ]);
  for (const result of receiptCounts) if (result.error) throw new Error(result.error.message);
  const [ok, failed, ready] = receiptCounts.map((result) => result.count ?? 0);

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  return {
    campaign: campaign as AnnouncementDeliveryReport["campaign"],
    deliveries: rows.map((row) => {
      const device = Array.isArray(row.push_devices)
        ? row.push_devices[0] as Record<string, unknown> | undefined
        : row.push_devices as Record<string, unknown> | null;
      const userId = typeof device?.user_id === "string" ? device.user_id : "unknown";
      const platform = device?.platform === "ios" || device?.platform === "android"
        ? device.platform
        : "unknown";
      return {
        id: String(row.id),
        userReference: userId === "unknown" ? userId : userId.slice(0, 8),
        platform,
        appVersion: typeof device?.app_version === "string" ? device.app_version : null,
        status: String(row.status),
        providerTicketId: typeof row.provider_ticket_id === "string" ? row.provider_ticket_id : null,
        errorCode: typeof row.error_code === "string" ? row.error_code : null,
        receiptStatus: row.receipt_status === "ok" || row.receipt_status === "error" ? row.receipt_status : null,
        receiptErrorCode: typeof row.receipt_error_code === "string" ? row.receipt_error_code : null,
        attemptCount: Number(row.attempt_count ?? 0),
        updatedAt: String(row.updated_at ?? ""),
      };
    }),
    total: count ?? rows.length,
    pendingCount: pendingCount ?? 0,
    receipts: { ok, failed, ready },
    recoverableStaleSending: campaign.status === "sending" && Date.now() - Date.parse(campaign.updated_at) > 15 * 60 * 1000,
    page: safePage,
    perPage: safePerPage,
  };
}

/** Asks Expo what happened to recent pushes. Cron does the same every 30 minutes once it is set up. */
export async function checkPushReceipts(): Promise<{ error?: string }> {
  await requireAdminUser();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return { error: "Missing server dispatch configuration" };
  const response = await fetch(`${supabaseUrl}/functions/v1/check-push-receipts`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-internal-service-token": serviceRoleKey },
    cache: "no-store",
  }).catch(() => null);
  return response?.ok ? {} : { error: "Delivery results could not be checked. Try again in a few minutes." };
}

async function getCandidatesForAudience(
  admin: ReturnType<typeof createAdminClient>,
  audience: Extract<AnnouncementAudience, { type: "selected" | "filters" }>,
): Promise<AnnouncementCandidate[]> {
  if (audience.type === "selected") {
    const userIds = normalizeUserIds(audience.userIds);
    if (userIds.length === 0) throw new Error("Select at least one user");
    if (userIds.length > 1_000) throw new Error("Audience exceeds the 1,000 user limit");
    return getAnnouncementCandidatesByIds(admin, userIds);
  }
  return getFilteredAnnouncementCandidates(admin, audience.filters);
}

function requireTargetedPushReady(): { minimumAppVersion: string } {
  const minimumAppVersion = targetedPushMinimumVersion();
  if (!minimumAppVersion) {
    throw new Error("Selected-user announcements are not enabled for a compatible app release yet");
  }
  return { minimumAppVersion };
}

function maskContact(value: string | null) {
  if (!value) return "No contact details";
  if (value.includes("@")) {
    const [local, domain] = value.split("@", 2);
    return `${local.slice(0, 1)}***@${domain}`;
  }
  const digits = value.replace(/\D/g, "");
  return digits.length >= 3 ? `••••${digits.slice(-2)}` : "Contact available";
}

function normalizeUuid(value: string, message: string): string {
  // PostgreSQL's uuid type accepts any canonical hexadecimal UUID value. Do not
  // reject stored IDs based on RFC version/variant bits; legacy/imported rows can
  // legitimately contain values outside those bit patterns.
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error(message);
  }
  return value.toLowerCase();
}

type SendAnnouncementResult = {
  campaignId: string;
  queued: number;
  status: string;
  accepted?: number;
  rejected?: number;
  skipped?: number;
  unknown?: number;
  error?: string;
  previewInvalidated?: boolean;
};

function failedSendResult(campaignId: string, error?: string): SendAnnouncementResult {
  return { campaignId, queued: 0, status: "failed", ...(error ? { error } : {}) };
}

async function dispatchQueuedCampaign(
  campaignId: string,
  admin: ReturnType<typeof createAdminClient>,
): Promise<SendAnnouncementResult> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    await admin
      .from("announcement_campaigns")
      .update({ status: "failed", error_message: "Missing server dispatch configuration" })
      .eq("id", campaignId)
      .eq("status", "queued");
    return failedSendResult(campaignId, "Missing server dispatch configuration");
  }

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/functions/v1/send-announcement`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
      },
      body: JSON.stringify({ campaign_id: campaignId }),
      cache: "no-store",
    });
  } catch {
    revalidatePath("/announcements");
    return {
      campaignId,
      queued: 0,
      status: "queued",
      error: "Campaign is queued; refresh the report to check provider status.",
    };
  }

  const result = await response.json().catch(() => ({})) as Record<string, unknown>;
  for (const path of ["/announcements", "/announcements/" + campaignId]) {
    revalidatePath(path);
  }
  const resultStatus = typeof result.status === "string" ? result.status : "queued";
  if (!response.ok) {
    return {
      campaignId,
      queued: Number(result.attempted ?? 0),
      status: resultStatus,
      error: typeof result.error === "string" ? result.error : "Campaign worker could not confirm status.",
    };
  }

  return {
    campaignId,
    queued: Number(result.attempted ?? 0),
    accepted: Number(result.accepted ?? 0),
    rejected: Number(result.rejected ?? 0),
    skipped: Number(result.skipped ?? 0),
    unknown: Number(result.unknown ?? 0),
    status: resultStatus,
  };
}

async function queueAnnouncementAndSend(options: {
  title: string;
  body: string;
  deepLink: string | null;
  audienceType: "single_user";
  targetUserId: string | null;
  idempotencyKey: string;
  revalidatePaths: string[];
}, authenticatedUser?: Awaited<ReturnType<typeof requireAdminUser>>): Promise<SendAnnouncementResult> {
  const user = authenticatedUser ?? await requireAdminUser();
  if (process.env.ENABLE_ADMIN_ANNOUNCEMENTS === "false") {
    return failedSendResult("", "Announcements are disabled by configuration");
  }
  const message = normalizeAnnouncementMessage(options);

  if (options.audienceType === "single_user" && !options.targetUserId) {
    return {
      campaignId: "",
      queued: 0,
      status: "failed",
      error: "User is required for targeted push",
    };
  }

  const adminClient = createAdminClient();
  const idempotencyKey = normalizeUuid(options.idempotencyKey, "Invalid request key");
  const requestHash = createHash("sha256")
    .update(JSON.stringify({
      kind: "single_user_send",
      title: message.title,
      body: message.body,
      deepLink: message.deepLink,
      targetUserId: options.targetUserId,
    }))
    .digest("hex");

  const existing = await findSingleUserCampaign(adminClient, idempotencyKey);
  if (existing) return await recoverSingleUserCampaign(existing, requestHash, adminClient);

  const { data: snapshot, error: snapshotError } = await adminClient.rpc("create_announcement_campaign_snapshot", {
    p_title: message.title,
    p_body: message.body,
    p_deep_link: message.deepLink,
    p_audience_type: options.audienceType,
    p_target_user_id: options.targetUserId,
    p_candidate_user_count: 1,
    p_candidate_user_ids: null,
    p_push_device_ids: null,
    p_candidate_details: null,
    p_created_by: user.id,
    p_idempotency_key: idempotencyKey,
    p_request_hash: requestHash,
  });
  if (snapshotError) {
    if (snapshotError.code === "23505") {
      const racedCampaign = await findSingleUserCampaign(adminClient, idempotencyKey);
      if (racedCampaign) return await recoverSingleUserCampaign(racedCampaign, requestHash, adminClient);
    }
    return {
      campaignId: "",
      queued: 0,
      status: "failed",
      error: snapshotError.message,
    };
  }
  const snapshotRow = Array.isArray(snapshot) ? snapshot[0] as Record<string, unknown> | undefined : undefined;
  const campaignId = typeof snapshotRow?.campaign_id === "string" ? snapshotRow.campaign_id : "";
  if (!campaignId) return failedSendResult("", "Campaign snapshot could not be created");

  for (const p of options.revalidatePaths) {
    revalidatePath(p);
  }
  const queued = await queueSingleUserDraft(campaignId, adminClient);
  if (!queued.ok) return { ...failedSendResult(campaignId, queued.error), previewInvalidated: queued.expired };
  return dispatchQueuedCampaign(campaignId, adminClient);
}

async function queueSingleUserDraft(
  campaignId: string,
  admin: ReturnType<typeof createAdminClient>,
): Promise<{ ok: true } | { ok: false; error: string; expired?: boolean }> {
  const { data: campaign, error: readError } = await admin
    .from("announcement_campaigns")
    .select("status,preview_expires_at")
    .eq("id", campaignId)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!campaign) return { ok: false, error: "Campaign was not found" };
  if (campaign.status === "queued") return { ok: true };
  if (campaign.status !== "draft") return { ok: false, error: "Campaign snapshot is no longer a draft" };
  const now = new Date().toISOString();
  if (!campaign.preview_expires_at || Date.parse(campaign.preview_expires_at) <= Date.parse(now)) {
    return { ok: false, error: "This campaign snapshot expired before it could be queued.", expired: true };
  }

  const { data: queued, error: queueError } = await admin
    .from("announcement_campaigns")
    .update({ status: "queued", queued_at: now, error_message: null })
    .eq("id", campaignId)
    .eq("status", "draft")
    .gt("preview_expires_at", now)
    .select("id")
    .maybeSingle();
  if (queueError) throw new Error(queueError.message);
  if (queued) return { ok: true };

  const { data: current, error: currentError } = await admin
    .from("announcement_campaigns")
    .select("status,preview_expires_at")
    .eq("id", campaignId)
    .maybeSingle();
  if (currentError) throw new Error(currentError.message);
  if (current?.status === "queued") return { ok: true };
  const expired = !current?.preview_expires_at || Date.parse(current.preview_expires_at) <= Date.now();
  return { ok: false, error: expired ? "This campaign snapshot expired before it could be queued." : "Campaign snapshot could not be queued.", expired };
}

type ExistingSingleUserCampaign = {
  id: string | null;
  request_hash: string | null;
  status: string;
  preview_expires_at: string | null;
  attempted_count: number | null;
  success_count: number | null;
  failure_count: number | null;
  skipped_count: number | null;
  unknown_count: number | null;
  error_message: string | null;
};

async function findSingleUserCampaign(
  admin: ReturnType<typeof createAdminClient>,
  idempotencyKey: string,
): Promise<ExistingSingleUserCampaign | null> {
  const { data: request, error: requestError } = await admin
    .from("announcement_campaign_idempotency")
    .select("campaign_id,request_hash")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (requestError) throw new Error(requestError.message);
  if (!request) return null;
  if (!request.campaign_id) {
    return {
      id: null,
      request_hash: request.request_hash,
      status: "deleted",
      preview_expires_at: null,
      attempted_count: 0,
      success_count: 0,
      failure_count: 0,
      skipped_count: 0,
      unknown_count: 0,
      error_message: null,
    };
  }

  const { data: campaign, error: campaignError } = await admin
    .from("announcement_campaigns")
    .select("id,request_hash,status,preview_expires_at,attempted_count,success_count,failure_count,skipped_count,unknown_count,error_message")
    .eq("id", request.campaign_id)
    .maybeSingle();
  if (campaignError) throw new Error(campaignError.message);
  if (!campaign) {
    return {
      id: null,
      request_hash: request.request_hash,
      status: "deleted",
      preview_expires_at: null,
      attempted_count: 0,
      success_count: 0,
      failure_count: 0,
      skipped_count: 0,
      unknown_count: 0,
      error_message: null,
    };
  }
  return campaign as ExistingSingleUserCampaign;
}

async function recoverSingleUserCampaign(
  campaign: ExistingSingleUserCampaign,
  requestHash: string,
  admin: ReturnType<typeof createAdminClient>,
): Promise<SendAnnouncementResult> {
  if (campaign.request_hash !== requestHash) {
    return failedSendResult(campaign.id ?? "", "This request key is already bound to different content.");
  }
  if (!campaign.id || campaign.status === "deleted") {
    return failedSendResult(
      "",
      "This campaign was deleted. This retry was not sent; start a new request to send again.",
    );
  }
  if (campaign.status === "draft") {
    const queued = await queueSingleUserDraft(campaign.id, admin);
    if (!queued.ok) return { ...failedSendResult(campaign.id, queued.error), previewInvalidated: queued.expired };
    return dispatchQueuedCampaign(campaign.id, admin);
  }
  if (campaign.status === "queued") return dispatchQueuedCampaign(campaign.id, admin);
  return {
    campaignId: campaign.id,
    queued: campaign.attempted_count ?? 0,
    status: campaign.status,
    accepted: campaign.success_count ?? 0,
    rejected: campaign.failure_count ?? 0,
    skipped: campaign.skipped_count ?? 0,
    unknown: campaign.unknown_count ?? 0,
    ...(campaign.error_message ? { error: campaign.error_message } : {}),
  };
}

/** Push announcement to a single user’s registered devices only. */
/** Permanently remove a campaign, delivery rows (CASCADE), and mobile read receipts (CASCADE). */
export async function deleteAnnouncementCampaign(
  campaignId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdminUser();
    const id = campaignId.trim();
    if (!id) {
      return { ok: false, error: "Invalid campaign id" };
    }

    const admin = createAdminClient();
    const { error, count } = await admin
      .from("announcement_campaigns")
      .delete({ count: "exact" })
      .eq("id", id)
      .in("status", ["draft", "sent", "partial", "failed", "unknown"]);

    if (error) {
      return { ok: false, error: error.message };
    }
    if (count === 0) {
      return { ok: false, error: "Campaign not found, already deleted, or currently queued/sending" };
    }

    revalidatePath("/announcements");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Delete failed",
    };
  }
}

export async function sendAnnouncementToUser(input: {
  targetUserId: string;
  title: string;
  body: string;
  deepLink?: string | null;
  idempotencyKey: string;
}): Promise<SendAnnouncementResult> {
  try {
    const user = await requireAdminUser();
    const uid = normalizeUuid(input.targetUserId, "User id is required");
    return await queueAnnouncementAndSend({
      title: input.title,
      body: input.body,
      deepLink: input.deepLink ?? null,
      audienceType: "single_user",
      targetUserId: uid,
      idempotencyKey: input.idempotencyKey,
      revalidatePaths: ["/announcements", `/users/${uid}`],
    }, user);
  } catch (error) {
    return {
      campaignId: "",
      queued: 0,
      status: "failed",
      error: error instanceof Error ? error.message : "Announcement send failed",
    };
  }
}
