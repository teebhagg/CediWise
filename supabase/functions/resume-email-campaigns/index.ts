/**
 * Continues emails that still have people pending: after midnight when the daily limit
 * stopped them, or after a few minutes when a send was interrupted. Called by cron.
 * `send-email-campaign` does the sending, so its limits and duplicate checks apply here too.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { hasInternalServiceToken } from "../_shared/internalServiceAuth.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CRON_SECRET = (Deno.env.get("CRON_SECRET") ?? "").trim();
// One sender call can take about 45 seconds. The next scheduled run carries on from here.
const START_BUDGET_MS = 70_000;

type Campaign = { id: string; source_support_case_id: string | null; created_by: string | null };

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!hasInternalServiceToken(req, CRON_SECRET, SERVICE_ROLE_KEY)) return json({ error: "Unauthorized" }, 401);
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const startedAt = Date.now();
  const totals = { sent: 0, failed: 0, paused: 0, errors: 0 };

  const { data, error } = await supabase
    .from("email_campaigns")
    .select("id,source_support_case_id,created_by")
    .lte("resume_at", new Date().toISOString())
    .in("status", ["queued", "sending"])
    // Oldest first, so a new email cannot use up the day ahead of one already waiting.
    .order("created_at")
    .limit(20);
  if (error) {
    console.error("Could not list emails to resume", error.message);
    return json({ error: "Could not list emails to resume" }, 500);
  }

  for (const campaign of (data ?? []) as Campaign[]) {
    let remaining = Infinity;
    while (remaining > 0 && Date.now() - startedAt < START_BUDGET_MS) {
      const result = await send(campaign.id);
      if (!result) {
        // The sender already moved resume_at on, so this is tried again in a few minutes.
        totals.errors += 1;
        break;
      }
      totals.sent += result.success;
      totals.failed += result.failed;
      if (campaign.source_support_case_id && campaign.created_by && result.status === "sent") {
        const { error: caseError } = await supabase.rpc("admin_mark_support_case_waiting", {
          p_case_id: campaign.source_support_case_id,
          p_actor_user_id: campaign.created_by,
          p_request_key: campaign.id,
        });
        if (caseError) console.error("Could not move the support case to waiting", caseError.message);
      }
      if (result.paused_until) {
        totals.paused += 1;
        break;
      }
      if (result.remaining >= remaining) break;
      remaining = result.remaining;
    }
  }
  return json(totals);
});

type SendResult = { success: number; failed: number; remaining: number; status: string; paused_until: string | null };

async function send(campaignId: string): Promise<SendResult | null> {
  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/send-email-campaign`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        apikey: SERVICE_ROLE_KEY,
      },
      body: JSON.stringify({ campaign_id: campaignId }),
    });
    if (response.ok) return await response.json();
    console.error("send-email-campaign returned", response.status, campaignId);
  } catch (error) {
    console.error("send-email-campaign could not be reached", error instanceof Error ? error.message : error);
  }
  return null;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
