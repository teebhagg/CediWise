/**
 * Sends a previously reviewed announcement snapshot.
 * Only the dashboard server holding the service-role key may invoke this function.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  classifyExpoResponse,
  isSafeToResumeAnnouncementDelivery,
  summarizeAnnouncementDeliveries,
  type NewAnnouncementDeliveryStatus,
} from "../_shared/announcement-delivery.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const EXPO_ACCESS_TOKEN = Deno.env.get("EXPO_ACCESS_TOKEN") ?? "";
const CAMPAIGNS_ENABLED = Deno.env.get("ENABLE_ADMIN_ANNOUNCEMENTS") !== "false";
const TARGETED_PUSH_ENABLED = Deno.env.get("ENABLE_TARGETED_ADMIN_PUSH") === "true";
const TARGETED_MINIMUM_VERSION = Deno.env.get("TARGETED_ADMIN_PUSH_MIN_APP_VERSION")?.trim() ?? "";
const CAMPAIGN_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type CampaignRow = {
  id: string;
  title: string;
  body: string;
  deep_link: string | null;
  audience_type: "all" | "single_user" | "selected_group";
  target_user_id: string | null;
  status: string;
  updated_at: string;
  eligible_device_count: number;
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
  if (!CAMPAIGN_ID_PATTERN.test(campaignId)) return json({ error: "Invalid campaign id" }, 400);

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: campaignData, error: loadError } = await supabase
    .from("announcement_campaigns")
    .select("id,title,body,deep_link,audience_type,target_user_id,status,updated_at,eligible_device_count")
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
      await markInterruptedDeliveriesUnknown(supabase, campaign.id);
      return await finalizeCampaign(supabase, campaign.id);
    }
    return await readCampaignSummary(supabase, campaign.id, "sending", 202);
  }
  if (campaign.status !== "queued") {
    return await readCampaignSummary(supabase, campaign.id, campaign.status);
  }

  const { data: claimed, error: claimError } = await supabase
    .from("announcement_campaigns")
    .update({ status: "sending", error_message: null })
    .eq("id", campaign.id)
    .eq("status", "queued")
    .select("id")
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

  try {
    let deliveries = await listDeliveries(supabase, campaign.id);
    if (deliveries.length === 0 && campaign.audience_type !== "selected_group") {
      await createLegacyDeliverySnapshot(supabase, campaign);
      deliveries = await listDeliveries(supabase, campaign.id);
    }
    if (deliveries.length === 0) {
      await failSendingCampaign(supabase, campaign.id, "Campaign has no eligible device snapshot");
      return json({ status: "failed", attempted: 0, accepted: 0, rejected: 0, skipped: 0, unknown: 0 }, 409);
    }

    const pending = deliveries.filter((row) => isSafeToResumeAnnouncementDelivery(row.status));
    const devices = await loadPushDevices(supabase, pending.map((row) => row.push_device_id));
    const deviceById = new Map(devices.map((device) => [device.id, device]));
    const ready: Array<{ delivery: DeliveryRow; device: PushDeviceRow }> = [];
    const skipped: Array<{ id: string; status: string; error_code: string; error_message: string }> = [];

    for (const delivery of pending) {
      const device = deviceById.get(delivery.push_device_id);
      if (!device || !device.is_active) {
        skipped.push({ id: delivery.id, status: "skipped", error_code: "device_inactive", error_message: "Device was inactive at dispatch." });
      } else if (device.expo_push_token !== delivery.expo_push_token) {
        skipped.push({ id: delivery.id, status: "skipped", error_code: "token_changed", error_message: "Device token changed after preview." });
      } else if (
        campaign.audience_type === "selected_group" &&
        !isVersionAtLeast(device.app_version, TARGETED_MINIMUM_VERSION)
      ) {
        skipped.push({ id: delivery.id, status: "skipped", error_code: "client_incompatible", error_message: "Device app is below the targeted inbox minimum version." });
      } else {
        ready.push({ delivery, device });
      }
    }

    await persistOutcomes(supabase, skipped.map((row) => ({ ...row, updated_at: new Date().toISOString() })));

    if (!EXPO_ACCESS_TOKEN && ready.length > 0) {
      await persistOutcomes(supabase, ready.map(({ delivery }) => ({
        id: delivery.id,
        status: "skipped",
        error_code: "provider_not_configured",
        error_message: "Push provider is not configured.",
        updated_at: new Date().toISOString(),
      })));
      return await finalizeCampaign(supabase, campaign.id);
    }

    const deepLink = isLocalDeepLink(campaign.deep_link) ? campaign.deep_link : "/";
    for (let offset = 0; offset < ready.length; offset += 100) {
      const chunk = ready.slice(offset, offset + 100);
      const now = new Date().toISOString();
      const sendingRows = chunk.map(({ delivery }) => ({
        id: delivery.id,
        status: "sending",
        attempt_count: delivery.attempt_count + 1,
        updated_at: now,
      }));
      await persistOutcomes(supabase, sendingRows);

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
          body: JSON.stringify(chunk.map(({ delivery, device }) => ({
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

      const outcomes = classifyExpoResponse(responseStatus, payload, chunk.length);
      const invalidDevices: Array<{ id: string; token: string }> = [];
      const deliveryOutcomes = chunk.map(({ delivery, device }, index) => {
        const outcome = outcomes[index];
        if (outcome.errorCode === "DeviceNotRegistered") {
          invalidDevices.push({ id: device.id, token: delivery.expo_push_token });
        }
        return {
          id: delivery.id,
          status: outcome.status,
          provider_ticket_id: outcome.providerTicketId,
          error_code: outcome.errorCode,
          error_message: outcome.errorMessage,
          updated_at: new Date().toISOString(),
        };
      });
      await persistOutcomes(supabase, deliveryOutcomes);
      await Promise.all(invalidDevices.map(({ id, token }) =>
        supabase
          .from("push_devices")
          .update({ is_active: false })
          .eq("id", id)
          .eq("expo_push_token", token)
          .eq("is_active", true),
      ));
    }

    return await finalizeCampaign(supabase, campaign.id);
  } catch {
    // Do not repeat the provider call when its result is uncertain.
    await markInterruptedDeliveriesUnknown(supabase, campaign.id);
    return await finalizeCampaign(supabase, campaign.id);
  }
});

function isTrustedDashboardRequest(req: Request) {
  const authorization = req.headers.get("authorization") ?? "";
  const bearer = authorization.replace(/^Bearer\s+/i, "");
  return bearer === SUPABASE_SERVICE_ROLE_KEY && req.headers.get("apikey") === SUPABASE_SERVICE_ROLE_KEY;
}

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
  const candidateUserCount = campaign.audience_type === "single_user"
    ? (campaign.target_user_id ? 1 : 0)
    : await countAuthUsers(supabase);
  const recipientUserCount = new Set(eligible.map((device) => device.user_id)).size;
  await supabase
    .from("announcement_campaigns")
    .update({
      candidate_user_count: candidateUserCount,
      recipient_user_count: recipientUserCount,
      eligible_device_count: eligible.length,
      excluded_user_count: Math.max(0, candidateUserCount - recipientUserCount),
      excluded_device_count: Math.max(0, devices.length - eligible.length),
    })
    .eq("id", campaign.id);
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
      .select("id,user_id,expo_push_token,is_active,app_version")
      .in("id", ids.slice(offset, offset + 100));
    if (error) throw error;
    devices.push(...((data ?? []) as PushDeviceRow[]));
  }
  return devices;
}

async function persistOutcomes(supabase: ReturnType<typeof createClient>, rows: Array<Record<string, unknown>>) {
  for (let offset = 0; offset < rows.length; offset += 500) {
    const { error } = await supabase
      .from("announcement_deliveries")
      .upsert(rows.slice(offset, offset + 500), { onConflict: "id" });
    if (error) throw error;
  }
}

async function markInterruptedDeliveriesUnknown(supabase: ReturnType<typeof createClient>, campaignId: string) {
  const deliveries = await listDeliveries(supabase, campaignId).catch(() => []);
  const now = new Date().toISOString();
  await persistOutcomes(supabase, deliveries
    .filter((row) => row.status === "sending")
    .map((row) => ({
    id: row.id,
    status: "unknown",
    error_code: "worker_interrupted",
    error_message: "The worker stopped before it could confirm the provider outcome.",
    updated_at: now,
  })));
}

async function failQueuedCampaign(supabase: ReturnType<typeof createClient>, campaignId: string, message: string) {
  await supabase
    .from("announcement_campaigns")
    .update({ status: "failed", error_message: message })
    .eq("id", campaignId)
    .eq("status", "queued");
}

async function failSendingCampaign(supabase: ReturnType<typeof createClient>, campaignId: string, message: string) {
  await supabase
    .from("announcement_campaigns")
    .update({ status: "failed", error_message: message, sent_at: new Date().toISOString() })
    .eq("id", campaignId)
    .eq("status", "sending");
}

async function finalizeCampaign(supabase: ReturnType<typeof createClient>, campaignId: string) {
  const deliveries = await listDeliveries(supabase, campaignId);
  const summary = summarizeAnnouncementDeliveries(deliveries.map((row) => ({
    status: row.status === "success" ? "accepted" : row.status === "error" ? "rejected" : row.status,
    attemptCount: Number(row.attempt_count ?? 0),
  })));
  const { error } = await supabase
    .from("announcement_campaigns")
    .update({
      status: summary.campaignStatus,
      sent_at: new Date().toISOString(),
      attempted_count: summary.attemptedCount,
      success_count: summary.acceptedCount,
      failure_count: summary.rejectedCount,
      skipped_count: summary.skippedCount,
      unknown_count: summary.unknownCount,
      error_message: summary.rejectedCount + summary.skippedCount + summary.unknownCount > 0
        ? "One or more device outcomes were rejected, skipped, or unknown."
        : null,
    })
    .eq("id", campaignId);
  if (error) return json({ error: "Campaign outcomes could not be saved" }, 500);
  return json({
    status: summary.campaignStatus,
    attempted: summary.attemptedCount,
    accepted: summary.acceptedCount,
    rejected: summary.rejectedCount,
    skipped: summary.skippedCount,
    unknown: summary.unknownCount,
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
