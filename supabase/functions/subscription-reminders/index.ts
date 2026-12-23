import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const PAGE_SIZE = 500;
const PUSH_BATCH_SIZE = 100;
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-service-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type SubscriptionRow = {
  id: string;
  user_id: string;
  plan: string;
  status: string;
  payment_preference: string | null;
  billing_cycle: string | null;
  pending_billing_cycle?: string | null;
  next_billing_date: string | null;
  trial_ends_at: string | null;
};
type Candidate = {
  sub: SubscriptionRow;
  reminderType: string;
  anchorDate: string;
  days: number;
  planKey: string;
};
type PushDevice = { user_id: string; expo_push_token: string };
type Dependencies = {
  env: (name: string) => string | undefined;
  createAdmin: (url: string, key: string) => any;
  fetch: typeof fetch;
  now?: () => Date;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function hasToken(req: Request, env: Dependencies["env"]): boolean {
  const token = (req.headers.get("x-internal-service-token") ?? "").trim();
  const expected = (env("CRON_SECRET") || env("SUPABASE_SERVICE_ROLE_KEY") || "").trim();
  return !!token && !!expected && token === expected;
}

function utcDate(value: string): string {
  return new Date(value).toISOString().slice(0, 10);
}

function dateDiffDays(laterDate: string, earlierDate: string): number {
  const later = Date.parse(`${laterDate}T00:00:00.000Z`);
  const earlier = Date.parse(`${earlierDate}T00:00:00.000Z`);
  return Math.round((later - earlier) / 86400000);
}

function planKey(sub: SubscriptionRow, cadence = sub.billing_cycle): string {
  return `${sub.plan}_${cadence === "yearly" ? "yearly" : cadence === "quarterly" ? "quarterly" : "monthly"}`;
}

function renewalCadence(sub: SubscriptionRow): string | null {
  if (sub.payment_preference === "momo" &&
    (sub.pending_billing_cycle === "monthly" || sub.pending_billing_cycle === "quarterly" || sub.pending_billing_cycle === "yearly")) {
    return sub.pending_billing_cycle;
  }
  return sub.billing_cycle;
}

export function findCandidates(rows: SubscriptionRow[], today: string): Candidate[] {
  const candidates: Candidate[] = [];
  for (const sub of rows) {
    if (sub.status === "trial" && sub.trial_ends_at) {
      const anchorDate = utcDate(sub.trial_ends_at);
      const days = dateDiffDays(anchorDate, today);
      if (days === 3 || days === 1) candidates.push({
        sub, reminderType: `trial_end_t${days}`, anchorDate, days, planKey: planKey(sub),
      });
    }
    if (
      sub.status === "active" && sub.plan !== "free" &&
      sub.payment_preference === "momo" && sub.next_billing_date
    ) {
      const anchorDate = utcDate(sub.next_billing_date);
      const days = dateDiffDays(anchorDate, today);
      if (days >= 0 && days <= 3 && (days === 3 || days === 1 || days === 0)) candidates.push({
        sub, reminderType: `momo_renewal_t${days}`, anchorDate, days, planKey: planKey(sub, renewalCadence(sub)),
      });
    }
  }
  return candidates;
}

function reminderCopy(candidate: Candidate) {
  const due = candidate.days === 0 ? "today" : `in ${candidate.days} days`;
  if (candidate.reminderType.startsWith("trial_end_")) {
    return {
      title: "Your CediWise trial is ending soon",
      body: `Your free trial ends ${due}. Choose a plan to keep your paid features.`,
    };
  }
  return {
    title: candidate.days === 0 ? "Your MoMo renewal is due today" : "Your MoMo renewal is coming up",
    body: `Your ${candidate.sub.plan.toUpperCase()} plan renews ${due}. Open CediWise to renew and keep your paid features.`,
  };
}

async function readAllSubscriptions(admin: any) {
  const rows: SubscriptionRow[] = [];
  for (let offset = 0; offset < 10_000; offset += PAGE_SIZE) {
    const { data, error } = await admin.from("subscriptions")
      .select("id,user_id,plan,status,payment_preference,billing_cycle,pending_billing_cycle,next_billing_date,trial_ends_at")
      .in("status", ["active", "trial"])
      .neq("plan", "free")
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error("Subscription lookup failed");
    const page = (data ?? []) as SubscriptionRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return { rows, truncated: false };
  }
  return { rows, truncated: true };
}

async function claimReminder(admin: any, candidate: Candidate): Promise<string | null> {
  const { data, error } = await admin.from("subscription_reminders").insert({
    subscription_id: candidate.sub.id,
    user_id: candidate.sub.user_id,
    reminder_type: candidate.reminderType,
    cycle_anchor_date: candidate.anchorDate,
    channel: "push",
    metadata: { days_before_due: candidate.days, plan_key: candidate.planKey, delivery_status: "claimed" },
  }).select("id").maybeSingle();
  if (error?.code === "23505") return null;
  if (error || !data?.id) throw new Error("Reminder claim failed");
  return String(data.id);
}

export function createSubscriptionRemindersHandler(deps: Dependencies) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
    if (!hasToken(req, deps.env)) return json({ error: "Unauthorized" }, 401);
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    const url = deps.env("SUPABASE_URL");
    const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const expoToken = deps.env("EXPO_ACCESS_TOKEN");
    if (!url || !serviceKey || !expoToken) return json({ error: "Server misconfigured" }, 503);

    try {
      const admin = deps.createAdmin(url, serviceKey);
      const today = utcDate((deps.now?.() ?? new Date()).toISOString());
      const { rows, truncated } = await readAllSubscriptions(admin);
      const candidates = findCandidates(rows, today);
      const eligible: Array<{ candidate: Candidate; reminderId: string }> = [];
      let duplicateCount = 0;
      for (const candidate of candidates) {
        const reminderId = await claimReminder(admin, candidate);
        if (!reminderId) { duplicateCount++; continue; }
        eligible.push({ candidate, reminderId });
      }

      const userIds = [...new Set(eligible.map(({ candidate }) => candidate.sub.user_id))];
      const prefsByUser = new Map<string, Record<string, unknown>>();
      const devices: PushDevice[] = [];
      for (let offset = 0; offset < userIds.length; offset += 500) {
        const ids = userIds.slice(offset, offset + 500);
        const [{ data: profiles, error: profileError }, { data: deviceRows, error: deviceError }] = await Promise.all([
          admin.from("profiles").select("id,notification_preferences").in("id", ids),
          admin.from("push_devices").select("user_id,expo_push_token").in("user_id", ids).eq("is_active", true),
        ]);
        if (profileError || deviceError) throw new Error("Reminder recipients lookup failed");
        for (const profile of profiles ?? []) prefsByUser.set(profile.id, profile.notification_preferences ?? {});
        devices.push(...((deviceRows ?? []) as PushDevice[]));
      }

      const tokenByUser = new Map<string, string[]>();
      for (const device of devices) {
        const tokens = tokenByUser.get(device.user_id) ?? [];
        tokens.push(device.expo_push_token);
        tokenByUser.set(device.user_id, tokens);
      }

      let accepted = 0;
      let skipped = 0;
      const activityRows: Record<string, unknown>[] = [];
      for (const { candidate, reminderId } of eligible) {
        const prefs = prefsByUser.get(candidate.sub.user_id) ?? {};
        const tokens = tokenByUser.get(candidate.sub.user_id) ?? [];
        if (prefs["N-REMINDER"] !== true || tokens.length === 0) {
          skipped++;
          await admin.from("subscription_reminders").update({
            metadata: { days_before_due: candidate.days, plan_key: candidate.planKey, delivery_status: tokens.length ? "opted_out" : "no_active_device" },
          }).eq("id", reminderId);
          continue;
        }
        const copy = reminderCopy(candidate);
        let reminderAccepted = false;
        for (let offset = 0; offset < tokens.length; offset += PUSH_BATCH_SIZE) {
          const chunk = tokens.slice(offset, offset + PUSH_BATCH_SIZE);
          let response: Response;
          try {
            response = await deps.fetch("https://exp.host/--/api/v2/push/send", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${expoToken}` },
              body: JSON.stringify(chunk.map((to) => ({
                to, title: copy.title, body: copy.body,
                data: { deep_link: `/upgrade?planKey=${encodeURIComponent(candidate.planKey)}`, reminderId },
                sound: "default",
              }))),
            });
          } catch {
            response = new Response(null, { status: 503 });
          }
          let payload: any = null;
          try { payload = await response.json(); } catch { /* provider response is unknown */ }
          const tickets = Array.isArray(payload?.data) ? payload.data : [];
          const batchAccepted = response.ok && tickets.some((ticket: any) => ticket?.status === "ok");
          reminderAccepted ||= batchAccepted;
        }
        if (reminderAccepted) {
          accepted++;
          const sentAt = new Date().toISOString();
          await admin.from("subscription_reminders").update({
            sent_at: sentAt,
            metadata: { days_before_due: candidate.days, plan_key: candidate.planKey, delivery_status: "provider_accepted" },
          }).eq("id", reminderId);
          activityRows.push({
            user_id: candidate.sub.user_id,
            event_type: "reminder_sent",
            from_tier: candidate.sub.plan,
            to_tier: candidate.sub.plan,
            from_status: candidate.sub.status,
            to_status: candidate.sub.status,
            metadata: { reminder_id: reminderId, reminder_type: candidate.reminderType, cycle_anchor_date: candidate.anchorDate, channel: "push" },
          });
        }
      }
      if (activityRows.length) {
        const { error } = await admin.from("subscription_activity_log").insert(activityRows);
        if (error) throw new Error("Reminder activity logging failed");
      }
      return json({ ok: true, checked: rows.length, candidates: candidates.length, accepted, skipped, duplicates: duplicateCount, truncated });
    } catch {
      return json({ error: "Subscription reminders failed" }, 500);
    }
  };
}

if (import.meta.main) {
  Deno.serve(createSubscriptionRemindersHandler({
    env: (name) => Deno.env.get(name),
    createAdmin: (url, key) => createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }),
    fetch,
  }));
}
