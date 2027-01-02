import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { dailyLimit, limitReached, nextMidnight, startOfDay } from "./daily-limit.ts";
import { hasTrustedDispatchAuthorization } from "./dispatch-auth.ts";
import { DEFAULT_LOGO_URL, DEFAULT_SENDER_NAME, escapeHtml, renderLetter } from "./letterhead.ts";
import { isPastRetryWindow } from "./retry-window.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Campaign = {
  id: string;
  template_key: "general_update" | "support_response" | "feedback_followup" | "join_beta" | "app_update" | "customer_checkin" | "maintenance_notice" | "educational_tip";
  subject: string;
  message_body: string;
  message_body_html: string | null;
  message_body_text: string | null;
  cta_label: string | null;
  cta_url: string | null;
  status: "queued" | "sending" | "sent" | "failed" | "partial_failed";
  in_reply_to_message_id: string | null;
  recipient_count: number;
  created_at: string;
};

type Recipient = {
  id: string;
  user_id: string | null;
  newsletter_subscriber_id: string | null;
  email: string;
  recipient_name: string | null;
  error_code: string | null;
  created_at: string;
};

type SenderConfig = {
  senderName: string;
  senderEmail: string;
  logoUrl: string;
};

// Stop well before the platform's time limit. The dashboard calls again while
// `remaining` is above zero.
const SEND_BUDGET_MS = 40_000;
// If nothing continues an unfinished email, for example because the browser was
// closed, the scheduled job takes over after this long.
const TAKE_OVER_MS = 10 * 60_000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function paragraphize(value: string) {
  return value
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map(
      (chunk) =>
        `<p>${escapeHtml(chunk).replaceAll("\n", "<br />")}</p>`,
    )
    .join("\n");
}

function getSenderConfig(): SenderConfig {
  const senderName = Deno.env.get("EMAIL_SENDER_NAME") || DEFAULT_SENDER_NAME;
  const senderEmail = Deno.env.get("EMAIL_SENDER_EMAIL") || "joshua.ansah@cediwise.app";
  const logoUrl = Deno.env.get("EMAIL_LOGO_URL") || DEFAULT_LOGO_URL;

  return {
    senderName,
    senderEmail,
    logoUrl,
  };
}

async function newsletterUnsubscribeUrl(subscriberId: string | null) {
  if (!subscriberId) return null;
  const secret = Deno.env.get("NEWSLETTER_UNSUBSCRIBE_SECRET");
  if (!secret || secret.length < 32) {
    throw new Error("NEWSLETTER_UNSUBSCRIBE_SECRET is not configured");
  }
  const baseUrl = (Deno.env.get("PUBLIC_SITE_URL") || "https://cediwise.app").replace(/\/$/, "");
  const data = new TextEncoder().encode(`newsletter-unsubscribe:${subscriberId}`);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signatureBytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, data));
  const signature = btoa(String.fromCharCode(...signatureBytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  return `${baseUrl}/api/newsletter/unsubscribe?token=${encodeURIComponent(`${subscriberId}.${signature}`)}`;
}

async function renderEmailTemplate(
  campaign: Campaign,
  recipient: Recipient,
  sender: SenderConfig,
) {
  return renderLetter({
    subject: campaign.subject,
    bodyHtml: campaign.message_body_html?.trim() || paragraphize(campaign.message_body || ""),
    bodyText: campaign.message_body_text?.trim() || campaign.message_body || "",
    ctaLabel: campaign.cta_label,
    ctaUrl: campaign.cta_url,
    recipientName: recipient.recipient_name,
    senderName: sender.senderName,
    logoUrl: sender.logoUrl,
    // Not today's date: a retry must repeat the same email.
    date: campaign.created_at,
    unsubscribeUrl: await newsletterUnsubscribeUrl(recipient.newsletter_subscriber_id),
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceRoleKey) {
    return jsonResponse({ error: "Server misconfigured" }, 503);
  }
  if (!hasTrustedDispatchAuthorization(req.headers.get("authorization"), serviceRoleKey)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const campaignId = body?.campaign_id;

    if (!campaignId || typeof campaignId !== "string") {
      return jsonResponse({ error: "campaign_id is required" }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const emailFromAddress = Deno.env.get("EMAIL_FROM_ADDRESS");
    // With a reply domain, replies reach the dashboard inbox and identify the
    // email they answer. Without one they go to the mailbox below, as before.
    const replyDomain = Deno.env.get("EMAIL_REPLY_DOMAIN");
    const emailReplyTo = Deno.env.get("EMAIL_REPLY_TO") || "joshua.ansah@cediwise.app";

    if (!supabaseUrl || !serviceRoleKey || !resendApiKey || !emailFromAddress) {
      return jsonResponse({ error: "Server misconfigured" }, 503);
    }

    const sender = getSenderConfig();
    const fromAddress = `${sender.senderName} <${emailFromAddress}>`;

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: campaign, error: campaignError } = await admin
      .from("email_campaigns")
      .select("id,template_key,subject,message_body,message_body_html,message_body_text,cta_label,cta_url,status,in_reply_to_message_id,recipient_count,created_at")
      .eq("id", campaignId)
      .maybeSingle<Campaign>();

    if (campaignError || !campaign) {
      return jsonResponse({ error: campaignError?.message ?? "Campaign not found" }, 404);
    }

    if (campaign.status === "sent") {
      return jsonResponse({ campaign_id: campaignId, attempted: 0, success: 0, failed: 0, status: "sent" });
    }

    if (campaign.status !== "queued" && campaign.status !== "sending") {
      return jsonResponse({ error: `Campaign status '${campaign.status}' is not sendable` }, 409);
    }

    const { error: startError } = await admin
      .from("email_campaigns")
      .update({
        status: "sending",
        error_message: null,
        resume_at: new Date(Date.now() + TAKE_OVER_MS).toISOString(),
        paused_for_limit: false,
      })
      .eq("id", campaignId);
    if (startError) throw startError;

    const { data: recipients, error: recipientsError } = await admin
      .from("email_recipients")
      .select("id,user_id,newsletter_subscriber_id,email,recipient_name,error_code,created_at")
      .eq("campaign_id", campaignId)
      .eq("delivery_status", "queued");

    if (recipientsError) {
      // The campaign stays unfinished, so the scheduled job can try again.
      return jsonResponse({ error: recipientsError.message }, 500);
    }

    const rows = (recipients ?? []) as Array<Recipient>;
    const startedAt = Date.now();

    let attempted = 0;
    let success = 0;
    let failed = 0;
    let suppressed = 0;
    let pausedUntil: string | null = null;
    // Replies to one person are always tried; Resend decides whether they still fit.
    const limit = campaign.recipient_count > 1 ? dailyLimit(Deno.env.get("EMAIL_DAILY_LIMIT")) : Infinity;

    for (let index = 0; index < rows.length; index++) {
      if (Date.now() - startedAt > SEND_BUDGET_MS) break;
      const recipient = rows[index];
      if (recipient.newsletter_subscriber_id) {
        const { data: activeSubscriber, error: subscriberError } = await admin
          .from("newsletter_subscribers")
          .select("id")
          .eq("id", recipient.newsletter_subscriber_id)
          .eq("status", "active")
          .maybeSingle();
        if (subscriberError) throw subscriberError;
        if (!activeSubscriber) {
          suppressed += 1;
          await admin
            .from("email_recipients")
            .update({
              delivery_status: "suppressed",
              error_code: "newsletter_unsubscribed",
              error_message: "Subscriber unsubscribed before delivery.",
            })
            .eq("id", recipient.id);
          continue;
        }
      }
      const { data: blocked, error: blockedError } = await admin
        .from("email_suppressions")
        .select("reason")
        .eq("email", recipient.email.toLowerCase())
        .maybeSingle<{ reason: string }>();
      if (blockedError) throw blockedError;
      if (blocked) {
        suppressed += 1;
        await admin
          .from("email_recipients")
          .update({
            delivery_status: "suppressed",
            error_code: "address_blocked",
            error_message: blocked.reason === "complaint"
              ? "Not sent: this person marked an earlier email as spam."
              : blocked.reason === "bounce"
                ? "Not sent: an earlier email to this address bounced."
                : "Not sent: this address is blocked in Resend.",
          })
          .eq("id", recipient.id)
          .eq("delivery_status", "queued");
        continue;
      }
      // A retry can wait in the queue past the time Resend would recognise it.
      if (isPastRetryWindow(recipient)) {
        failed += 1;
        const { error: expiredError } = await admin
          .from("email_recipients")
          .update({ delivery_status: "failed", error_message: "Not sent again: an earlier attempt has no recorded result and may have arrived." })
          .eq("id", recipient.id)
          .eq("delivery_status", "queued");
        if (expiredError) throw expiredError;
        continue;
      }
      // One time for the count and the resume date, in case midnight passes in between.
      const now = new Date();
      if (limit !== Infinity) {
        // Counts every dashboard email, because they all use the same Resend allowance.
        const { count: sentToday, error: countError } = await admin
          .from("email_recipients")
          .select("id", { count: "exact", head: true })
          .gte("sent_at", startOfDay(now).toISOString());
        if (countError) throw countError;
        if ((sentToday ?? 0) >= limit) {
          pausedUntil = nextMidnight(now).toISOString();
          break;
        }
      }
      const rendered = await renderEmailTemplate(campaign, recipient, sender);

      // Claim the recipient before sending, so an overlapping run skips them and
      // a crash leaves an explicit unknown outcome instead of a silent resend.
      const { data: claimed, error: claimError } = await admin
        .from("email_recipients")
        .update({
          delivery_status: "failed",
          error_code: "outcome_unknown",
          error_message: "Sending started but no result was recorded.",
        })
        .eq("id", recipient.id)
        .eq("delivery_status", "queued")
        .select("id")
        .maybeSingle();
      if (claimError) throw claimError;
      if (!claimed) continue;
      attempted += 1;

      let resendRes: Response;
      try {
        resendRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${resendApiKey}`,
            "Idempotency-Key": `email-recipient/${recipient.id}`,
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [recipient.email],
            reply_to: replyDomain
              ? `reply+${recipient.id.replaceAll("-", "")}@${replyDomain}`
              : emailReplyTo,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
            // Lets a bounce or complaint find this recipient.
            tags: [{ name: "recipient_id", value: recipient.id }],
            ...(campaign.in_reply_to_message_id
              ? {
                headers: {
                  "In-Reply-To": campaign.in_reply_to_message_id,
                  References: campaign.in_reply_to_message_id,
                },
              }
              : {}),
          }),
        });
      } catch (error) {
        console.error("Resend request failed", error);
        failed += 1;
        continue;
      }

      if (!resendRes.ok) {
        const text = await resendRes.text();
        const refusal = limitReached(resendRes.status, text);
        if (refusal) {
          const { data: outcome, error: requeueError } = await admin.rpc("requeue_refused_email", {
            p_recipient_id: recipient.id,
            p_user_id: recipient.user_id,
            p_error_code: recipient.error_code,
          });
          if (requeueError) throw requeueError;
          attempted -= 1;
          if (outcome === "suppressed") suppressed += 1;
          if (refusal === "quota") {
            pausedUntil = nextMidnight(now).toISOString();
            break;
          }
          await sleep(2000);
          continue;
        }
        failed += 1;
        await admin
          .from("email_recipients")
          .update({
            delivery_status: "failed",
            // An earlier attempt may still have arrived, so keep its 24-hour limit.
            error_code: recipient.error_code === "outcome_unknown" ? "outcome_unknown" : `http_${resendRes.status}`,
            error_message: text.slice(0, 300),
          })
          .eq("id", recipient.id);
      } else {
        const payload = await resendRes.json().catch(() => null);
        success += 1;
        // Separate from the result below, which a bounce may already have replaced:
        // the email still counts towards the daily limit.
        await admin.from("email_recipients").update({ sent_at: new Date().toISOString() }).eq("id", recipient.id);
        await admin
          .from("email_recipients")
          .update({
            delivery_status: "sent",
            error_code: null,
            error_message: null,
            provider_message_id: typeof payload?.id === "string" ? payload.id : null,
          })
          .eq("id", recipient.id)
          // A bounce can be reported before this runs, and must not be overwritten.
          .eq("error_code", "outcome_unknown");
      }

      if (index < rows.length - 1) {
        await sleep(1000);
      }
    }

    if (pausedUntil) {
      const { error: pauseError } = await admin
        .from("email_campaigns")
        .update({ resume_at: pausedUntil, paused_for_limit: true })
        .eq("id", campaignId);
      if (pauseError) throw pauseError;
    }

    // Totals cover the whole campaign, including earlier batches and retries.
    const { data: totals, error: totalsError } = await admin.rpc("refresh_email_campaign_totals", { p_campaign_id: campaignId });
    if (totalsError) throw totalsError;

    return jsonResponse({
      campaign_id: campaignId,
      attempted,
      success,
      failed,
      suppressed,
      remaining: totals.remaining,
      total_sent: totals.sent,
      total_failed: totals.failed,
      status: totals.status,
      paused_until: totals.remaining > 0 ? pausedUntil : null,
    });
  } catch (error) {
    console.error("send-email-campaign failed", error);
    return jsonResponse({ error: error instanceof Error ? error.message : "Unexpected error" }, 500);
  }
});
