import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { hasTrustedDispatchAuthorization } from "./dispatch-auth.ts";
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

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function paragraphize(value: string) {
  return value
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map(
      (chunk) =>
        `<p style=\"margin:0 0 14px;color:#D4D4D8;line-height:1.72;font-size:15px;\">${escapeHtml(chunk).replaceAll("\n", "<br />")}</p>`,
    )
    .join("\n");
}

function getSenderConfig(): SenderConfig {
  const senderName = Deno.env.get("EMAIL_SENDER_NAME") || "Joshua Ansah @ CediWise";
  const senderEmail = Deno.env.get("EMAIL_SENDER_EMAIL") || "joshua.ansah@cediwise.app";
  const logoUrl =
    Deno.env.get("EMAIL_LOGO_URL") ||
    "https://cediwise.app/cediwise-smooth-light-logo.png";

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
  const name = recipient.recipient_name?.trim() || "there";
  const preheader =
    campaign.template_key === "feedback_followup"
      ? "Thanks for helping improve CediWise"
      : campaign.template_key === "support_response"
        ? "A quick update from CediWise support"
        : campaign.template_key === "join_beta"
          ? "Join the CediWise beta in 2 minutes"
          : campaign.template_key === "app_update"
            ? "New features are now available on CediWise!"
            : campaign.template_key === "customer_checkin"
              ? "We're checking in on your experience"
              : campaign.template_key === "educational_tip"
                ? "A quick tip for your financial growth"
                : campaign.template_key === "maintenance_notice"
                  ? "Scheduled Maintenance: CediWise App"
                  : "An update from CediWise";

  const ctaBlock = campaign.cta_url
    ? `<a href=\"${escapeHtml(campaign.cta_url)}\" style=\"display:inline-block;padding:12px 20px;border-radius:999px;background:#34D399;color:#052E22;text-decoration:none;font-weight:700;font-size:14px;\">${escapeHtml(campaign.cta_label || "Open CediWise")}</a>`
    : "";

  function inlineBodyStyles(html: string) {
    return html
      .replace(/<p>/g, '<p style="margin:0 0 14px;color:#D4D4D8;line-height:1.7;">')
      .replace(/<ul>/g, '<ul style="margin:0 0 14px;padding-left:20px;color:#D4D4D8;">')
      .replace(/<ol>/g, '<ol style="margin:0 0 14px;padding-left:20px;color:#D4D4D8;">')
      .replace(/<li>/g, '<li style="margin:0 0 8px;color:#D4D4D8;">')
      .replace(/<h2>/g, '<h2 style="margin:18px 0 12px;color:#F4F4F5;font-size:18px;font-weight:700;">')
      .replace(/<h3>/g, '<h3 style="margin:16px 0 10px;color:#F4F4F5;font-size:16px;font-weight:700;">')
      .replace(/<strong>/g, '<strong style="color:#F4F4F5;font-weight:700;">')
      .replace(/<blockquote>/g, '<blockquote style="margin:0 0 14px;padding-left:16px;border-left:2px solid #34D399;font-style:italic;color:#A1A1AA;">');
  }

  const unsubscribeUrl = await newsletterUnsubscribeUrl(recipient.newsletter_subscriber_id);
  const rawBodyHtml = campaign.message_body_html?.trim() || paragraphize(campaign.message_body || "");
  const bodyHtml = inlineBodyStyles(rawBodyHtml);
  const bodyText = campaign.message_body_text?.trim() || campaign.message_body || "";

  const html = `<!doctype html>
<html>
  <head>
    <style>
      body, table, td, p, a, li, blockquote { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
      p, li, blockquote { color: #D4D4D8; }
      h1, h2, h3 { color: #F4F4F5; }
      a { color: #34D399; }
    </style>
  </head>
  <body style="margin:0;padding:0;background:#070A09;color:#D4D4D8;font-family:Inter,Segoe UI,Arial,sans-serif;">
    <span style="display:none;opacity:0;visibility:hidden;height:0;width:0;overflow:hidden;">${escapeHtml(preheader)}</span>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 14px;background:#070A09;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;border:1px solid #1F2937;border-radius:22px;overflow:hidden;background:#0E1210;box-shadow:0 24px 60px rgba(0,0,0,0.35);">
            <tr>
              <td style="padding:22px 24px;background:linear-gradient(180deg, rgba(16,185,129,0.20), rgba(16,185,129,0.04));border-bottom:1px solid #1F2937;">
                <div style="text-align:center;">
                  <img src="${escapeHtml(sender.logoUrl)}" alt="CediWise" width="40" height="40" style="display:block;border-radius:10px;margin:0 auto 10px;" />
                  <div style="font-size:20px;font-weight:800;color:#ECFEF6;letter-spacing:-0.2px;">CediWise</div>
                  <div style="font-size:11px;color:#9CA3AF;margin-top:4px;">Smart money decisions for Ghana</div>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 24px 10px;color:#D4D4D8;">
                <h1 style="margin:0 0 12px;color:#F4F4F5;font-size:24px;line-height:1.3;letter-spacing:-0.25px;">${escapeHtml(campaign.subject)}</h1>
                <p style="margin:0 0 14px;color:#D4D4D8;font-size:15px;line-height:1.7;">Hi ${escapeHtml(name)},</p>
                <div style="color:#D4D4D8;">${bodyHtml}</div>
                ${ctaBlock ? `<div style=\"margin-top:18px;\">${ctaBlock}</div>` : ""}
                <p style="margin:18px 0 0;color:#D4D4D8;font-size:15px;line-height:1.7;">
                  Best regards,<br />
                  ${escapeHtml(sender.senderName)}
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 24px 24px;border-top:1px solid #1F2937;">
                <p style="margin:0;color:#A1A1AA;font-size:12px;line-height:1.7;">
                  ${unsubscribeUrl ? `You are receiving the CediWise Money Brief because you subscribed. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a>.` : "You are receiving this email because you interacted with CediWise."}
                </p>
                <p style="margin:10px 0 0;color:#71717A;font-size:11px;line-height:1.7;">
                  Disclaimer: If this message is not intended for you, please ignore this email.
                </p>
                <p style="margin:10px 0 0;color:#71717A;font-size:11px;line-height:1.7;">
                  CediWise • cediwise.app
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `CediWise`,
    "",
    `Hi ${name},`,
    "",
    bodyText,
    campaign.cta_url
      ? `${campaign.cta_label || "Open CediWise"}: ${campaign.cta_url}`
      : "",
    "",
    `Best regards,`,
    sender.senderName,
    "",
    unsubscribeUrl ? `You are receiving the CediWise Money Brief because you subscribed. Unsubscribe: ${unsubscribeUrl}` : "You are receiving this email because you interacted with CediWise.",
    "Disclaimer: If this message is not intended for you, please ignore this email.",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    subject: campaign.subject,
    html,
    text,
  };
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
      .select("id,template_key,subject,message_body,message_body_html,message_body_text,cta_label,cta_url,status,in_reply_to_message_id")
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

    await admin
      .from("email_campaigns")
      .update({ status: "sending", error_message: null })
      .eq("id", campaignId);

    const { data: recipients, error: recipientsError } = await admin
      .from("email_recipients")
      .select("id,user_id,newsletter_subscriber_id,email,recipient_name,error_code,created_at")
      .eq("campaign_id", campaignId)
      .eq("delivery_status", "queued");

    if (recipientsError) {
      await admin
        .from("email_campaigns")
        .update({ status: "failed", error_message: recipientsError.message })
        .eq("id", campaignId);
      return jsonResponse({ error: recipientsError.message }, 500);
    }

    const rows = (recipients ?? []) as Array<Recipient>;
    const startedAt = Date.now();

    let attempted = 0;
    let success = 0;
    let failed = 0;
    let suppressed = 0;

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
        await admin
          .from("email_recipients")
          .update({
            delivery_status: "sent",
            error_code: null,
            error_message: null,
            provider_message_id: typeof payload?.id === "string" ? payload.id : null,
            sent_at: new Date().toISOString(),
          })
          .eq("id", recipient.id)
          // A bounce can be reported before this runs, and must not be overwritten.
          .eq("error_code", "outcome_unknown");
      }

      if (index < rows.length - 1) {
        await sleep(1000);
      }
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
      total_failed: totals.failed,
      status: totals.status,
    });
  } catch (error) {
    console.error("send-email-campaign failed", error);
    return jsonResponse({ error: error instanceof Error ? error.message : "Unexpected error" }, 500);
  }
});
