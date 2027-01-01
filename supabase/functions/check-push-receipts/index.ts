/**
 * Reads Expo's receipts for announcements that Expo accepted, and stops sending to
 * devices where the app was removed. Called by cron and by the dashboard server.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { classifyExpoReceipts, RECEIPT_MAX_AGE_MS, RECEIPT_MIN_AGE_MS } from "../_shared/announcement-delivery.ts";
import { hasInternalServiceToken } from "../_shared/internalServiceAuth.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CRON_SECRET = (Deno.env.get("CRON_SECRET") ?? "").trim();
const EXPO_ACCESS_TOKEN = Deno.env.get("EXPO_ACCESS_TOKEN") ?? "";
const PAGE = 500;
const MAX_PAGES = 10;

type Row = { id: string; push_device_id: string; expo_push_token: string; provider_ticket_id: string; updated_at: string };

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!hasInternalServiceToken(req, CRON_SECRET, SERVICE_ROLE_KEY) && !hasInternalServiceToken(req, "", SERVICE_ROLE_KEY)) {
    return json({ error: "Unauthorized" }, 401);
  }
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const now = Date.now();
  const oldest = new Date(now - RECEIPT_MAX_AGE_MS).toISOString();
  const newest = new Date(now - RECEIPT_MIN_AGE_MS).toISOString();
  const totals = { ok: 0, failed: 0, notReady: 0, devicesRemoved: 0 };

  try {
    let after = "00000000-0000-0000-0000-000000000000";
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const { data, error } = await supabase
        .from("announcement_deliveries")
        .select("id,push_device_id,expo_push_token,provider_ticket_id,updated_at")
        .eq("status", "accepted")
        .is("receipt_status", null)
        .not("provider_ticket_id", "is", null)
        .gte("updated_at", oldest)
        .lte("updated_at", newest)
        .gt("id", after)
        .order("id")
        .limit(PAGE);
      if (error) throw error;
      const rows = (data ?? []) as Row[];
      if (rows.length === 0) break;
      after = rows[rows.length - 1].id;

      const response = await fetch("https://exp.host/--/api/v2/push/getReceipts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify({ ids: rows.map((row) => row.provider_ticket_id) }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) throw new Error(`expo_http_${response.status}`);
      const receipts = classifyExpoReceipts(await response.json());

      const byOutcome = new Map<string, Row[]>();
      for (const row of rows) {
        const receipt = receipts.get(row.provider_ticket_id);
        if (!receipt) {
          totals.notReady += 1;
          continue;
        }
        if (receipt.status === "ok") totals.ok += 1;
        else totals.failed += 1;
        const key = receipt.errorCode ?? "";
        byOutcome.set(key, [...(byOutcome.get(key) ?? []), row]);
      }

      // Before the receipts are saved, so a failure here is tried again on the next run.
      for (const row of byOutcome.get("DeviceNotRegistered") ?? []) {
        // A device seen since the push has registered again, so leave it on.
        const { data: removed, error: deviceError } = await supabase
          .from("push_devices")
          .update({ is_active: false })
          .eq("id", row.push_device_id)
          .eq("expo_push_token", row.expo_push_token)
          .eq("is_active", true)
          .lte("last_seen_at", row.updated_at)
          .select("id");
        if (deviceError) throw deviceError;
        totals.devicesRemoved += removed?.length ?? 0;
      }
      for (const [errorCode, matched] of byOutcome) {
        for (let start = 0; start < matched.length; start += 100) {
          const { error: saveError } = await supabase
            .from("announcement_deliveries")
            .update(errorCode
              ? { receipt_status: "error", receipt_error_code: errorCode }
              : { receipt_status: "ok" })
            .in("id", matched.slice(start, start + 100).map((row) => row.id));
          if (saveError) throw saveError;
        }
      }
      if (rows.length < PAGE) break;
    }
    return json(totals);
  } catch (error) {
    console.error("check-push-receipts failed", error instanceof Error ? error.message : "database_error");
    return json({ error: "Receipts could not be checked", ...totals }, 502);
  }
});

function json(value: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
