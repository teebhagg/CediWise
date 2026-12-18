import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { hasMatchingImageSignature, readBoundedBody, readOCRSpaceText } from "../_shared/ocrSpace.ts";

const MAX_IMAGE_BYTES = 1_000_000;
const OCR_TIMEOUT_MS = 30_000;
const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "no-store",
};
const supportedTypes = new Set(["image/jpeg", "image/png", "image/gif", "image/tiff", "image/bmp"]);

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("OCR_SPACE_API_KEY");
  const isEnabled = Deno.env.get("SME_RECEIPT_OCR_ENABLED") === "true";
  const allowAnyLocalUser = Deno.env.get("SME_RECEIPT_OCR_ALLOW_ANY_AUTH_USER") === "true";
  const allowedUserIds = new Set((Deno.env.get("SME_RECEIPT_OCR_ALLOWED_USER_IDS") ?? "")
    .split(",").map((id) => id.trim()).filter(Boolean));
  const supabaseHost = supabaseUrl ? new URL(supabaseUrl).hostname : "";
  const isLocalSupabase = new Set(["kong", "localhost", "127.0.0.1", "host.docker.internal"]).has(supabaseHost);
  const authorization = request.headers.get("authorization") ?? "";
  const bearer = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !apiKey) return json({ error: "service_unavailable" }, 503);
  if (!isEnabled || (!allowedUserIds.size && !(isLocalSupabase && allowAnyLocalUser))) {
    return json({ error: "feature_unavailable" }, 503);
  }
  if (!bearer) return json({ error: "unauthorized" }, 401);

  const auth = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await auth.auth.getUser(bearer);
  if (error || !data.user) return json({ error: "unauthorized" }, 401);
  if (!isLocalSupabase || !allowAnyLocalUser) {
    if (!allowedUserIds.has(data.user.id)) return json({ error: "feature_unavailable" }, 503);
  }

  const contentType = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!supportedTypes.has(contentType)) return json({ error: "unsupported_image_type" }, 415);

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
    return json({ error: "image_too_large" }, 413);
  }

  let image: Uint8Array;
  try {
    image = await readBoundedBody(request.body, MAX_IMAGE_BYTES);
  } catch (cause) {
    const errorCode = cause instanceof Error ? cause.message : "invalid_image";
    return json({ error: errorCode }, errorCode === "image_too_large" ? 413 : 400);
  }
  if (image.byteLength === 0) return json({ error: "image_required" }, 400);
  if (!hasMatchingImageSignature(image, contentType)) return json({ error: "invalid_image" }, 415);

  const serverClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: quota, error: quotaError } = await serverClient.rpc("sme_reserve_receipt_ocr_quota", {
    p_user_id: data.user.id,
  });
  if (quotaError || !quota || typeof quota.reservation_id !== "string") {
    const code = quotaError?.message ?? "";
    if (code.includes("receipt_ocr_daily_limit_exceeded")) return json({ error: "receipt_ocr_daily_limit_exceeded" }, 429);
    if (code.includes("receipt_ocr_monthly_limit_exceeded")) return json({ error: "receipt_ocr_monthly_limit_exceeded" }, 429);
    if (code.includes("receipt_ocr_lifetime_limit_exceeded")) return json({ error: "receipt_ocr_lifetime_limit_exceeded" }, 429);
    if (code.includes("receipt_ocr_provider_daily_limit_exceeded")) return json({ error: "receipt_ocr_provider_daily_limit_exceeded" }, 429);
    if (code.includes("receipt_ocr_not_available")) return json({ error: "receipt_ocr_not_available" }, 403);
    return json({ error: "quota_unavailable" }, 503);
  }
  const reservationId = quota.reservation_id;
  let quotaSettled = false;

  const extensionByType: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/tiff": "tiff",
    "image/bmp": "bmp",
  };
  const form = new FormData();
  form.append("file", new Blob([image], { type: contentType }), `receipt.${extensionByType[contentType]}`);
  form.set("OCREngine", "2");
  form.set("language", "eng");
  form.set("isOverlayRequired", "false");

  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), OCR_TIMEOUT_MS);
  try {
    const response = await fetch("https://api.ocr.space/parse/image", {
      method: "POST",
      headers: { apikey: apiKey },
      body: form,
      signal: abort.signal,
    });
    if (!response.ok) return json({ error: "ocr_provider_unavailable" }, 502);

    let payload: unknown;
    try {
      const responseBytes = await readBoundedBody(response.body, 512_000);
      payload = JSON.parse(new TextDecoder().decode(responseBytes));
    } catch {
      return json({ error: "ocr_invalid_response" }, 502);
    }

    try {
      const text = readOCRSpaceText(payload);
      const { data: settled, error: settleError } = await serverClient.rpc("sme_settle_receipt_ocr_quota", {
        p_user_id: data.user.id,
        p_reservation_id: reservationId,
        p_succeeded: true,
      });
      if (settleError || settled !== true) return json({ error: "quota_unavailable" }, 503);
      quotaSettled = true;
      return json({ text });
    } catch (cause) {
      const knownErrors = new Set(["ocr_invalid_response", "ocr_no_text", "ocr_partial_result", "ocr_processing_failed"]);
      const candidate = cause instanceof Error ? cause.message : "";
      const errorCode = knownErrors.has(candidate) ? candidate : "ocr_processing_failed";
      return json({ error: errorCode }, errorCode === "ocr_no_text" ? 422 : 502);
    }
  } catch {
    return json({ error: abort.signal.aborted ? "ocr_timeout" : "ocr_provider_unavailable" }, 502);
  } finally {
    clearTimeout(timeout);
    if (!quotaSettled) {
      await serverClient.rpc("sme_settle_receipt_ocr_quota", {
        p_user_id: data.user.id,
        p_reservation_id: reservationId,
        p_succeeded: false,
      }).catch(() => undefined);
    }
  }
});
