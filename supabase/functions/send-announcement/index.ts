/**
 * Sends a previously reviewed announcement snapshot.
 * Only the dashboard server holding the service-role key may invoke this function.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  classifyExpoResponse,
  isSafeToResumeAnnouncementDelivery,
  summarizeAnnouncementDeliveries,
  shouldCreateLegacyAnnouncementSnapshot,
  prepareAnnouncementDeliveryUpdate,
  selectClaimedAnnouncementRows,
  isCanonicalAnnouncementCampaignId,
  preserveAnnouncementSentAt,
  claimAnnouncementRowsSequentially,
  type NewAnnouncementDeliveryStatus,
} from "../_shared/announcement-delivery.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const EXPO_ACCESS_TOKEN = Deno.env.get("EXPO_ACCESS_TOKEN") ?? "";
const CAMPAIGNS_ENABLED = Deno.env.get("ENABLE_ADMIN_ANNOUNCEMENTS") !== "false";
const TARGETED_PUSH_ENABLED = Deno.env.get("ENABLE_TARGETED_ADMIN_PUSH") === "true";
const TARGETED_MINIMUM_VERSION = Deno.env.get("TARGETED_ADMIN_PUSH_MIN_APP_VERSION")?.trim() ?? "";

type CampaignRow = {
  id: string;
  title: string;
  body: string;
  deep_link: string | null;
  audience_type: "all" | "single_user" | "selected_group" | "outdated_devices";
  target_user_id: string | null;
  status: string;
  updated_at: string;
  sent_at: string | null;
  eligible_device_count: number;
  snapshot_version: number;
  idempotency_key: string | null;
};

type DeliveryRow = {
  id: string;
  push_device_id: string;
  expo_push_token: string;
  status: NewAnnouncementDeliveryStatus | "success" | "error";
  attempt_count: number;
};

type PushDeviceRow = {
  id: string;
  user_id: string;
  expo_push_token: string;
  is_active: boolean;
  platform: string;
  app_version: string | null;
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: "Missing Supabase configuration" }, 500);
  }
  if (!isTrustedDashboardRequest(req)) return json({ error: "Unauthorized" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }
  const campaignId = typeof body.campaign_id === "string" ? body.campaign_id : "";
  if (!isCanonicalAnnouncementCampaignId(campaignId)) return json({ error: "Invalid campaign id" }, 400);

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: campaignData, error: loadError } = await supabase
    .from("announcement_campaigns")
    .select("id,title,body,deep_link,audience_type,target_user_id,status,updated_at,sent_at,eligible_device_count,snapshot_version,idempotency_key")
    .eq("id", campaignId)
    .maybeSingle();
  if (loadError || !campaignData) {
    return json({ error: loadError?.message ?? "Campaign not found" }, 404);
  }
  const campaign = campaignData as CampaignRow;

  if (!CAMPAIGNS_ENABLED) {
    await failQueuedCampaign(supabase, campaign.id, "Announcements are disabled by configuration");
    return json({ status: "failed", error: "Announcements are disabled by configuration" }, 409);
  }
  if (campaign.audience_type === "selected_group" && !targetedPushReady()) {
    await failQueuedCampaign(supabase, campaign.id, "Targeted announcements are disabled");
    return json({ status: "failed", error: "Targeted announcements are disabled" }, 409);
  }

  if (campaign.status === "sending") {
    if (Date.now() - Date.parse(campaign.updated_at) > 15 * 60 * 1000) {
      return await recoverStaleCampaign(supabase, campaign.id, campaign.updated_at, campaign.sent_at);
    }
    return await readCampaignSummary(supabase, campaign.id, "sending", 202);
  }
  if (campaign.status !== "queued") {
    return await readCampaignSummary(supabase, campaign.id, campaign.status);
  }

  const { data: claimed, error: claimError } = await supabase
    .from("announcement_campaigns")
    .update({ status: "sending", error_message: null, updated_at: new Date().toISOString() })
    .eq("id", campaign.id)
    .eq("status", "queued")
    .select("id,updated_at")
    .maybeSingle();
  if (claimError) return json({ error: "Campaign could not be claimed" }, 500);
  if (!claimed) {
    const { data: current } = await supabase
      .from("announcement_campaigns")
      .select("status")
      .eq("id", campaign.id)
      .maybeSingle();
    return await readCampaignSummary(supabase, campaign.id, current?.status ?? "queued", 202);
  }
  const leaseUpdatedAt = claimed.updated_at as string;
  const invocationClaims: Array<{ id: string; attempt_count: number }> = [];

  try {
    let deliveries = await listDeliveries(supabase, campaign.id);
    if (deliveries.length === 0 && shouldCreateLegacyAnnouncementSnapshot(campaign.snapshot_version, campaign.audience_type, campaign.idempotency_key)) {
      await createLegacyDeliverySnapshot(supabase, campaign);
      deliveries = await listDeliveries(supabase, campaign.id);
    }
    if (deliveries.length === 0) {
      const failed = await failSendingCampaign(supabase, campaign.id, "Campaign has no eligible device snapshot", leaseUpdatedAt, campaign.sent_at);
      if (!failed) {
        const { data: current } = await supabase.from("announcement_campaigns").select("status").eq("id", campaign.id).maybeSingle();
        return await readCampaignSummary(supabase, campaign.id, current?.status ?? "sending", 202);
      }
      return json({ status: "failed", attempted: 0, accepted: 0, rejected: 0, skipped: 0, unknown: 0 }, 409);
    }

    const pending = deliveries.filter((row) => isSafeToResumeAnnouncementDelivery(row.status)).slice(0, 100);
    const deepLink = isLocalDeepLink(campaign.deep_link) ? campaign.deep_link : "/";
    if (pending.length > 0) {
      const latestVersions = campaign.audience_type === "outdated_devices" ? await loadLatestVersions(supabase) : null;
      const alreadyUpdated = (device: PushDeviceRow) => {
        const latest = latestVersions?.get(device.platform);
        return latest !== undefined && isVersionAtLeast(device.app_version, latest);
      };
      await assertCampaignLease(supabase, campaign.id, leaseUpdatedAt);
      const devices = await loadPushDevices(supabase, pending.map((row) => row.push_device_id));
      const deviceById = new Map(devices.map((device) => [device.id, device]));
      const ready: Array<{ delivery: DeliveryRow; device: PushDeviceRow }> = [];
      const skipped: Array<{ id: string; from_status: string; status: string; error_code: string; error_message: string; updated_at: string }> = [];
      for (const delivery of pending) {
        const device = deviceById.get(delivery.push_device_id);
        const reason = !device || !device.is_active ? ["device_inactive", "Device was inactive at dispatch."]
          : device.expo_push_token !== delivery.expo_push_token ? ["token_changed", "Device token changed after preview."]
          : campaign.audience_type === "selected_group" && !isVersionAtLeast(device.app_version, TARGETED_MINIMUM_VERSION) ? ["client_incompatible", "Device app is below the targeted inbox minimum version."]
          : alreadyUpdated(device) ? ["already_updated", "Device already has the latest app version."]
          : null;
        if (reason) skipped.push({ id: delivery.id, from_status: "pending", status: "skipped", error_code: reason[0], error_message: reason[1], updated_at: new Date().toISOString() });
        else ready.push({ delivery, device: device! });
      }
      await persistOutcomes(supabase, campaign.id, skipped);

      if (!EXPO_ACCESS_TOKEN) {
        await persistOutcomes(supabase, campaign.id, ready.map(({ delivery }) => ({
          id: delivery.id, from_status: "pending", status: "skipped", error_code: "provider_not_configured",
          error_message: "Push provider is not configured.", updated_at: new Date().toISOString(),
        })));
      } else if (ready.length > 0) {
      // Re-read device active/token state immediately before this bounded provider batch.
      await assertCampaignLease(supabase, campaign.id, leaseUpdatedAt);
      const latestDevices = await loadPushDevices(supabase, ready.map(({ delivery }) => delivery.push_device_id));
      const latestById = new Map(latestDevices.map((device) => [device.id, device]));
      const sendable = ready.filter(({ delivery }) => {
        const device = latestById.get(delivery.push_device_id);
        return !!device?.is_active && device.expo_push_token === delivery.expo_push_token && !alreadyUpdated(device) &&
          (campaign.audience_type !== "selected_group" || isVersionAtLeast(device.app_version, TARGETED_MINIMUM_VERSION));
      });
      const now = new Date().toISOString();
      await persistOutcomes(supabase, campaign.id, ready.filter((item) => !sendable.includes(item)).map(({ delivery }) => ({
        id: delivery.id, from_status: "pending", status: "skipped", error_code: "device_changed_before_send",
        error_message: "Device eligibility changed before submission.", updated_at: now,
      })));
      if (sendable.length > 0) {
      const chunk = sendable;
      const now = new Date().toISOString();
      const claimedRows = await claimPendingDeliveries(
        supabase,
        campaign.id,
        chunk.map(({ delivery }) => delivery),
        now,
        invocationClaims,
      );
      const claimedChunk = selectClaimedAnnouncementRows(chunk, claimedRows.map((row) => row.id));
      if (claimedChunk.length === 0) return await finalizeCampaign(supabase, campaign.id, leaseUpdatedAt, campaign.sent_at);
      try {
        await assertCampaignLease(supabase, campaign.id, leaseUpdatedAt);
      } catch (error) {
        if (!(error instanceof LostCampaignLeaseError)) throw error;
        await releaseUnsubmittedClaims(supabase, campaign.id, claimedChunk.map(({ delivery }) => delivery));
        const claimedIds = new Set(claimedChunk.map(({ delivery }) => delivery.id));
        for (let index = invocationClaims.length - 1; index >= 0; index -= 1) {
          if (claimedIds.has(invocationClaims[index].id)) invocationClaims.splice(index, 1);
        }
        const { data: current } = await supabase.from("announcement_campaigns").select("status").eq("id", campaign.id).maybeSingle();
        return await readCampaignSummary(supabase, campaign.id, current?.status ?? "sending", 202);
      }

      let responseStatus = 0;
      let payload: unknown = null;
      try {
        const response = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Bearer ${EXPO_ACCESS_TOKEN}`,
          },
          body: JSON.stringify(claimedChunk.map(({ delivery, device }) => ({
            to: device.expo_push_token,
            title: campaign.title,
            body: campaign.body,
            data: { deep_link: deepLink, type: "admin_announcement" },
            sound: "default",
          }))),
          signal: AbortSignal.timeout(12_000),
        });
        responseStatus = response.status;
        payload = await response.json().catch(() => null);
      } catch {
        responseStatus = 0;
      }

      const outcomes = classifyExpoResponse(responseStatus, payload, claimedChunk.length);
      const invalidDevices: Array<{ id: string; token: string }> = [];
      const deliveryOutcomes = claimedChunk.map(({ delivery, device }, index) => {
        const outcome = outcomes[index];
        if (outcome.errorCode === "DeviceNotRegistered") {
          invalidDevices.push({ id: device.id, token: delivery.expo_push_token });
        }
        return {
          id: delivery.id,
          from_status: "sending",
          status: outcome.status,
          provider_ticket_id: outcome.providerTicketId,
          error_code: outcome.errorCode,
          error_message: outcome.errorMessage,
          updated_at: new Date().toISOString(),
        };
      });
      await persistOutcomes(supabase, campaign.id, deliveryOutcomes);
      await Promise.all(invalidDevices.map(({ id, token }) =>
        supabase
          .from("push_devices")
          .update({ is_active: false })
          .eq("id", id)
          .eq("expo_push_token", token)
          .eq("is_active", true),
      ));
      }
      }
    }

    return await finalizeCampaign(supabase, campaign.id, leaseUpdatedAt, campaign.sent_at);
  } catch (error) {
    if (error instanceof LostCampaignLeaseError) {
      const { data: current } = await supabase.from("announcement_campaigns").select("status").eq("id", campaign.id).maybeSingle();
      return await readCampaignSummary(supabase, campaign.id, current?.status ?? "sending", 202);
    }
    if (error instanceof AmbiguousDeliveryClaimError) {
      const { data: current } = await supabase.from("announcement_campaigns").select("status,updated_at").eq("id", campaign.id).maybeSingle();
      if (current?.status === "sending" && current.updated_at === leaseUpdatedAt) {
        await releaseInvocationClaims(supabase, campaign.id, invocationClaims);
      }
      return await readCampaignSummary(supabase, campaign.id, current?.status ?? "sending", 202);
    }
    // Do not repeat the provider call when its result is uncertain.
    const { data: current } = await supabase.from("announcement_campaigns").select("status,updated_at").eq("id", campaign.id).maybeSingle();
    if (current?.status !== "sending" || current.updated_at !== leaseUpdatedAt) {
      return await readCampaignSummary(supabase, campaign.id, current?.status ?? "sending", 202);
    }
    await markInvocationClaimsUnknown(supabase, campaign.id, invocationClaims);
    return await finalizeCampaign(supabase, campaign.id, leaseUpdatedAt, campaign.sent_at);
  }
});

function isTrustedDashboardRequest(req: Request) {
  const authorization = req.headers.get("authorization") ?? "";
  const bearer = authorization.replace(/^Bearer\s+/i, "");
  return bearer === SUPABASE_SERVICE_ROLE_KEY && req.headers.get("apikey") === SUPABASE_SERVICE_ROLE_KEY;
}

class LostCampaignLeaseError extends Error {}
class AmbiguousDeliveryClaimError extends Error {}

function targetedPushReady() {
  return TARGETED_PUSH_ENABLED && /^\d+(?:\.\d+){1,3}$/.test(TARGETED_MINIMUM_VERSION);
}

function isVersionAtLeast(version: string | null, minimum: string) {
  if (!version || !/^\d+(?:\.\d+){1,3}$/.test(version) || !/^\d+(?:\.\d+){1,3}$/.test(minimum)) return false;
  const left = version.split(".").map(Number);
  const right = minimum.split(".").map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return true;
}

function isLocalDeepLink(value: string | null): value is string {
  return !!value && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") && !/[\u0000-\u001f\u007f]/.test(value);
}

async function createLegacyDeliverySnapshot(supabase: ReturnType<typeof createClient>, campaign: CampaignRow) {
  let query = supabase
    .from("push_devices")
    .select("id,user_id,expo_push_token,is_active");
  if (campaign.audience_type === "single_user" && campaign.target_user_id) {
    query = query.eq("user_id", campaign.target_user_id);
  }
  const devices: Array<{ id: string; user_id: string; expo_push_token: string; is_active: boolean }> = [];
  for (let offset = 0; ; offset += 1_000) {
    const { data, error } = await query.range(offset, offset + 999);
    if (error) throw error;
    const batch = data ?? [];
    devices.push(...batch);
    if (batch.length < 1_000) break;
  }
  const eligible = devices.filter((device) => device.is_active);
  for (let offset = 0; offset < eligible.length; offset += 500) {
    const { error } = await supabase.from("announcement_deliveries").upsert(
      eligible.slice(offset, offset + 500).map((device) => ({
        campaign_id: campaign.id,
        push_device_id: device.id,
        expo_push_token: device.expo_push_token,
        status: "pending",
      })),
      { onConflict: "campaign_id,push_device_id", ignoreDuplicates: true },
    );
    if (error) throw error;
  }
  // Legacy campaigns lack durable preview counts. Keep the active worker lease
  // untouched here; finalization owns campaign counter updates.
}

async function countAuthUsers(supabase: ReturnType<typeof createClient>) {
  let total = 0;
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1_000 });
    if (error) throw error;
    total += data.users.length;
    if (data.users.length < 1_000) return total;
  }
}

async function listDeliveries(supabase: ReturnType<typeof createClient>, campaignId: string): Promise<DeliveryRow[]> {
  const rows: DeliveryRow[] = [];
  for (let offset = 0; ; offset += 1_000) {
    const { data, error } = await supabase
      .from("announcement_deliveries")
      .select("id,push_device_id,expo_push_token,status,attempt_count")
      .eq("campaign_id", campaignId)
      .order("created_at", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw error;
    const batch = (data ?? []) as DeliveryRow[];
    rows.push(...batch);
    if (batch.length < 1_000) return rows;
  }
}

async function loadPushDevices(supabase: ReturnType<typeof createClient>, ids: string[]): Promise<PushDeviceRow[]> {
  const devices: PushDeviceRow[] = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data, error } = await supabase
      .from("push_devices")
      .select("id,user_id,expo_push_token,is_active,platform,app_version")
      .in("id", ids.slice(offset, offset + 100));
    if (error) throw error;
    devices.push(...((data ?? []) as PushDeviceRow[]));
  }
  return devices;
}

async function loadLatestVersions(supabase: ReturnType<typeof createClient>): Promise<Map<string, string>> {
  const { data, error } = await supabase.from("app_versions").select("platform,version").eq("is_active", true);
  if (error) throw error;
  return new Map((data ?? []).map((row: { platform: string; version: string }) => [row.platform, row.version]));
}

async function assertCampaignLease(supabase: ReturnType<typeof createClient>, campaignId: string, leaseUpdatedAt: string) {
  const { data, error } = await supabase
    .from("announcement_campaigns")
    .select("id")
    .eq("id", campaignId)
    .eq("status", "sending")
    .eq("updated_at", leaseUpdatedAt)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new LostCampaignLeaseError("Campaign worker lease was lost");
}

async function recoverStaleCampaign(
  supabase: ReturnType<typeof createClient>,
  campaignId: string,
  staleUpdatedAt: string,
  previousSentAt: string | null,
) {
  const recoveredAt = new Date().toISOString();
  const { data: recoveryClaim, error } = await supabase
    .from("announcement_campaigns")
    .update({ updated_at: recoveredAt })
    .eq("id", campaignId)
    .eq("status", "sending")
    .eq("updated_at", staleUpdatedAt)
    .select("id,updated_at")
    .maybeSingle();
  if (error) return json({ error: "Stale campaign recovery failed" }, 500);
  if (!recoveryClaim) {
    const { data: current } = await supabase.from("announcement_campaigns").select("status").eq("id", campaignId).maybeSingle();
    return await readCampaignSummary(supabase, campaignId, current?.status ?? "sending", 202);
  }
  await markInterruptedDeliveriesUnknown(supabase, campaignId);
  const deliveries = await listDeliveries(supabase, campaignId);
  const summary = summarizeAnnouncementDeliveries(deliveries.map((row) => ({
    status: row.status === "success" ? "accepted" : row.status === "error" ? "rejected" : row.status,
    attemptCount: Number(row.attempt_count ?? 0),
  })));
  const { data: recoveryFinalized, error: summaryError } = await supabase
    .from("announcement_campaigns")
    .update({
      status: summary.campaignStatus,
      attempted_count: summary.attemptedCount,
      success_count: summary.acceptedCount,
      failure_count: summary.rejectedCount,
      skipped_count: summary.skippedCount,
      unknown_count: summary.unknownCount,
      sent_at: preserveAnnouncementSentAt(previousSentAt, recoveredAt, summary.attemptedCount),
    })
    .eq("id", campaignId)
    .eq("status", "sending")
    .eq("updated_at", recoveryClaim.updated_at)
    .select("id")
    .maybeSingle();
  if (summaryError) return json({ error: "Campaign recovery summary could not be saved" }, 500);
  if (!recoveryFinalized) {
    const { data: current } = await supabase.from("announcement_campaigns").select("status").eq("id", campaignId).maybeSingle();
    return await readCampaignSummary(supabase, campaignId, current?.status ?? "partial", 202);
  }
  return json({ status: summary.campaignStatus, attempted: summary.attemptedCount, accepted: summary.acceptedCount,
    rejected: summary.rejectedCount, skipped: summary.skippedCount, unknown: summary.unknownCount, pending: summary.pendingCount }, 207);
}

async function persistOutcomes(
  supabase: ReturnType<typeof createClient>,
  campaignId: string,
  rows: Array<Record<string, unknown>>,
) {
  for (const row of rows) {
    const transition = prepareAnnouncementDeliveryUpdate(campaignId, row);
    const { error } = await supabase
      .from("announcement_deliveries")
      .update(transition.patch)
      .eq("id", transition.deliveryId)
      .eq("campaign_id", transition.campaignId)
      .eq("status", transition.expectedStatus);
    if (error) throw error;
  }
}

async function claimPendingDeliveries(
  supabase: ReturnType<typeof createClient>,
  campaignId: string,
  deliveries: DeliveryRow[],
  updatedAt: string,
  ownedClaims: Array<{ id: string; attempt_count: number }>,
): Promise<Array<{ id: string }>> {
  return await claimAnnouncementRowsSequentially(deliveries, async (delivery) => {
    const { data, error } = await supabase
      .from("announcement_deliveries")
      .update({ status: "sending", attempt_count: delivery.attempt_count + 1, updated_at: updatedAt })
      .eq("id", delivery.id)
      .eq("campaign_id", campaignId)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (error) {
      const { data: current, error: readError } = await supabase
        .from("announcement_deliveries")
        .select("status,attempt_count")
        .eq("id", delivery.id)
        .eq("campaign_id", campaignId)
        .maybeSingle();
      const state = readError ? "unreadable"
        : current?.status === "sending" && Number(current.attempt_count) === delivery.attempt_count + 1 ? "possibly-claimed"
        : current?.status === "pending" && Number(current.attempt_count) === delivery.attempt_count ? "not-claimed"
        : "changed";
      if (state === "possibly-claimed") {
        ownedClaims.push({ id: delivery.id, attempt_count: delivery.attempt_count + 1 });
      }
      throw new AmbiguousDeliveryClaimError(`Claim state ${state}`);
    }
    return data ? { id: delivery.id, attempt_count: delivery.attempt_count + 1 } : null;
  }, (claim) => {
    ownedClaims.push(claim);
  });
}

async function releaseUnsubmittedClaims(
  supabase: ReturnType<typeof createClient>,
  campaignId: string,
  deliveries: DeliveryRow[],
) {
  for (const delivery of deliveries) {
    const { error } = await supabase
      .from("announcement_deliveries")
      .update({ status: "pending", attempt_count: delivery.attempt_count, updated_at: new Date().toISOString() })
      .eq("id", delivery.id)
      .eq("campaign_id", campaignId)
      .eq("status", "sending")
      .eq("attempt_count", delivery.attempt_count + 1);
    if (error) throw error;
  }
}

async function releaseInvocationClaims(
  supabase: ReturnType<typeof createClient>,
  campaignId: string,
  claims: Array<{ id: string; attempt_count: number }>,
) {
  for (const claim of claims) {
    const { error } = await supabase
      .from("announcement_deliveries")
      .update({ status: "pending", attempt_count: claim.attempt_count - 1, updated_at: new Date().toISOString() })
      .eq("id", claim.id)
      .eq("campaign_id", campaignId)
      .eq("status", "sending")
      .eq("attempt_count", claim.attempt_count);
    if (error) throw error;
  }
}

async function markInterruptedDeliveriesUnknown(supabase: ReturnType<typeof createClient>, campaignId: string) {
  const deliveries = await listDeliveries(supabase, campaignId);
  const now = new Date().toISOString();
  await persistOutcomes(supabase, campaignId, deliveries
    .filter((row) => row.status === "sending")
    .map((row) => ({
    id: row.id,
    from_status: "sending",
    status: "unknown",
    error_code: "worker_interrupted",
    error_message: "The worker stopped before it could confirm the provider outcome.",
    updated_at: now,
  })));
}

async function markInvocationClaimsUnknown(
  supabase: ReturnType<typeof createClient>,
  campaignId: string,
  claims: Array<{ id: string; attempt_count: number }>,
) {
  const now = new Date().toISOString();
  for (const claim of claims) {
    const { error } = await supabase
      .from("announcement_deliveries")
      .update({
        status: "unknown",
        error_code: "worker_interrupted",
        error_message: "The worker stopped before it could confirm the provider outcome.",
        updated_at: now,
      })
      .eq("id", claim.id)
      .eq("campaign_id", campaignId)
      .eq("status", "sending")
      .eq("attempt_count", claim.attempt_count);
    if (error) throw error;
  }
}

async function failQueuedCampaign(supabase: ReturnType<typeof createClient>, campaignId: string, message: string) {
  await supabase
    .from("announcement_campaigns")
    .update({ status: "failed", error_message: message })
    .eq("id", campaignId)
    .eq("status", "queued");
}

async function failSendingCampaign(
  supabase: ReturnType<typeof createClient>,
  campaignId: string,
  message: string,
  leaseUpdatedAt: string,
  previousSentAt: string | null,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("announcement_campaigns")
    .update({ status: "failed", error_message: message, sent_at: previousSentAt })
    .eq("id", campaignId)
    .eq("status", "sending")
    .eq("updated_at", leaseUpdatedAt)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

async function finalizeCampaign(
  supabase: ReturnType<typeof createClient>,
  campaignId: string,
  leaseUpdatedAt: string,
  previousSentAt: string | null,
) {
  const deliveries = await listDeliveries(supabase, campaignId);
  const summary = summarizeAnnouncementDeliveries(deliveries.map((row) => ({
    status: row.status === "success" ? "accepted" : row.status === "error" ? "rejected" : row.status,
    attemptCount: Number(row.attempt_count ?? 0),
  })));
  const { data: finalized, error } = await supabase
    .from("announcement_campaigns")
    .update({
      status: summary.campaignStatus,
      sent_at: preserveAnnouncementSentAt(previousSentAt, new Date().toISOString(), summary.attemptedCount),
      updated_at: new Date().toISOString(),
      attempted_count: summary.attemptedCount,
      success_count: summary.acceptedCount,
      failure_count: summary.rejectedCount,
      skipped_count: summary.skippedCount,
      unknown_count: summary.unknownCount,
      error_message: summary.rejectedCount + summary.skippedCount + summary.unknownCount > 0
        ? "One or more device outcomes were rejected, skipped, or unknown."
        : null,
    })
    .eq("id", campaignId)
    .eq("status", "sending")
    .eq("updated_at", leaseUpdatedAt)
    .select("id")
    .maybeSingle();
  if (error) return json({ error: "Campaign outcomes could not be saved" }, 500);
  if (!finalized) {
    const { data: current } = await supabase.from("announcement_campaigns").select("status").eq("id", campaignId).maybeSingle();
    return await readCampaignSummary(supabase, campaignId, current?.status ?? "partial", 202);
  }
  return json({
    status: summary.campaignStatus,
    attempted: summary.attemptedCount,
    accepted: summary.acceptedCount,
    rejected: summary.rejectedCount,
    skipped: summary.skippedCount,
    unknown: summary.unknownCount,
    pending: summary.pendingCount,
  }, summary.campaignStatus === "sent" ? 200 : 207);
}

async function readCampaignSummary(
  supabase: ReturnType<typeof createClient>,
  campaignId: string,
  status: string,
  httpStatus = 200,
) {
  const deliveries = await listDeliveries(supabase, campaignId);
  const summary = summarizeAnnouncementDeliveries(deliveries.map((row) => ({
    status: row.status === "success" ? "accepted" : row.status === "error" ? "rejected" : row.status,
    attemptCount: Number(row.attempt_count ?? 0),
  })));
  return json({
    status,
    attempted: summary.attemptedCount,
    accepted: summary.acceptedCount,
    rejected: summary.rejectedCount,
    skipped: summary.skippedCount,
    unknown: summary.unknownCount,
  }, httpStatus);
}

function json(value: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
