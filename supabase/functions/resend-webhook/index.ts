/**
 * Resend webhook: customer replies, bounces, spam complaints and block-list changes.
 * Resend retries any response that is not 2xx, and every write here can be repeated.
 *
 * Secrets: RESEND_WEBHOOK_SECRET, RESEND_API_KEY (with receiving access), EMAIL_REPLY_DOMAIN.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  displayNameFromHeader,
  headerValue,
  htmlToPlainText,
  isAutomaticEmail,
  parseDeliveryEvent,
  routeInboundAddress,
  storableText,
  verifyResendSignature,
} from "../_shared/resendWebhook.ts";

const MAX_BODY_LENGTH = 50_000;
const SUPPRESSION_REASONS: Record<string, string> = { bounce: "bounce", complaint: "complaint", manual: "manual" };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const text = (value: unknown, maxLength: number) => storableText(String(value ?? ""), maxLength);
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
const bareAddress = (value: string) => (/<([^<>]+)>/.exec(value)?.[1] ?? value).trim().toLowerCase();

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("RESEND_WEBHOOK_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret || !supabaseUrl || !serviceRoleKey) return json({ error: "Server misconfigured" }, 503);

  const rawBody = await req.text();
  const trusted = await verifyResendSignature(rawBody, {
    id: req.headers.get("svix-id"),
    timestamp: req.headers.get("svix-timestamp"),
    signature: req.headers.get("svix-signature"),
  }, secret);
  if (!trusted) return json({ error: "Invalid signature" }, 401);

  try {
    const event = JSON.parse(rawBody) as { type?: string; created_at?: string; data?: Record<string, unknown> };
    const type = event.type ?? "";
    const data = event.data ?? {};
    // Retries keep the original time, which is how the database ignores an outdated one.
    const eventAt = event.created_at ?? null;
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    if (type === "suppression.added" || type === "suppression.removed") {
      const email = String(data.email ?? "");
      if (!email) return json({ ignored: true });
      const { error } = await admin.rpc("set_email_suppression", {
        p_email: email,
        p_reason: type === "suppression.removed" ? null : SUPPRESSION_REASONS[String(data.origin)] ?? "manual",
        p_event_at: eventAt,
      });
      if (error) throw error;
      return json({ ok: true });
    }

    const delivery = parseDeliveryEvent(type, data);
    if (delivery) {
      const { error } = await admin.rpc("record_email_delivery_event", { p_event: { ...delivery, eventAt } });
      if (error) throw error;
      return json({ ok: true });
    }

    if (type !== "email.received") return json({ ignored: true });

    const replyDomain = Deno.env.get("EMAIL_REPLY_DOMAIN");
    const apiKey = Deno.env.get("RESEND_API_KEY");
    if (!replyDomain || !apiKey) return json({ error: "Receiving is not configured" }, 503);
    const route = routeInboundAddress(
      [...strings(data.to), ...strings(data.cc), ...strings(data.received_for)].map(bareAddress),
      replyDomain,
    );
    const from = bareAddress(String(data.from ?? ""));
    // Mail from our own reply domain would be a loop.
    if (!route || !from.includes("@") || from.endsWith(`@${replyDomain.toLowerCase()}`)) return json({ ignored: true });

    // The webhook carries no message body; it has to be fetched.
    const emailId = String(data.email_id ?? "");
    const response = await fetch(
      `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}?html_format=cid`,
      { headers: { Authorization: `Bearer ${apiKey}` } },
    );
    if (!response.ok) throw new Error(`Could not fetch received email: HTTP ${response.status}`);
    const email = (await response.json()) as Record<string, unknown>;
    const headers = email.headers as Record<string, unknown> | null;
    const body = typeof email.text === "string" && email.text.trim()
      ? email.text.trim()
      : htmlToPlainText(typeof email.html === "string" ? email.html : "");

    const { error } = await admin.rpc("record_inbound_support_email", {
      p_email: {
        providerEmailId: emailId,
        recipientId: route.recipientId,
        messageId: text(email.message_id ?? data.message_id, 998),
        fromEmail: from,
        fromName: text(displayNameFromHeader(headerValue(headers, "from")), 200),
        subject: text(email.subject ?? data.subject, 500),
        bodyText: text(body, MAX_BODY_LENGTH),
        attachments: (Array.isArray(email.attachments) ? email.attachments : []).map((item) => ({
          id: item.id,
          filename: text(item.filename ?? "Attachment", 255),
          contentType: item.content_type ?? null,
          size: item.size ?? null,
        })),
        senderVerified: (email.authentication as { dmarc?: string } | null)?.dmarc === "pass",
        isAutomatic: isAutomaticEmail(headers, from),
        receivedAt: data.created_at ?? null,
      },
    });
    if (error) throw error;
    return json({ ok: true });
  } catch (error) {
    // Message content must not reach the logs.
    console.error("resend-webhook failed", error instanceof Error ? error.message : (error as { message?: string })?.message);
    return json({ error: "Processing failed" }, 500);
  }
});
