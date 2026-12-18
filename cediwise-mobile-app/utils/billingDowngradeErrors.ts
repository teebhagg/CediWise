const BILLING_DOWNGRADE_ERROR_MESSAGES: Record<string, string> = {
  unauthorized: "Your session has expired. Sign in again, then retry.",
  method_not_allowed: "We couldn't complete that plan change. Return to your subscription and try again.",
  server_misconfigured: "Billing is temporarily unavailable. Try again in a moment.",
  invalid_target_tier: "Choose a valid plan and try again.",
  invalid_action: "We couldn't complete that plan change. Refresh your subscription and try again.",
  subscription_not_found: "We couldn't find your current plan. Refresh and try again.",
  subscription_read_failed: "We couldn't load your current plan. Refresh and try again.",
  subscription_not_active: "Your plan can't be changed right now. Refresh your subscription details and try again.",
  provider_cancellation_required: "Your card plan must be cancelled with Paystack. Your paid access continues until the date shown in your subscription.",
  provider_plan_change_requires_provider_update: "Your card plan must be updated with Paystack before you can change plans.",
  provider_subscription_unavailable: "We couldn't confirm your Paystack plan, so we did not change it. Contact support before trying again.",
  provider_manage_link_unavailable: "Your plan has not changed. We couldn't open Paystack. Check your connection and try again.",
  provider_state_unverified: "We can't confirm whether your plan will renew, so your plan has not changed. Contact support to check your billing.",
  card_reactivation_requires_provider_confirmation: "We can't safely restart a card plan in the app. Check its status with Paystack or contact support before assuming it will renew.",
  cancellation_not_scheduled: "There is no scheduled cancellation to undo. Refresh your subscription details and try again.",
  verified_provider_binding_required: "We couldn't verify your card plan. Contact support before changing it.",
  provider_binding_read_failed: "We couldn't check your card plan. Try again in a moment.",
  subscription_tier_invalid: "We couldn't verify your current plan. Refresh and try again.",
  target_is_not_a_downgrade: "Choose a lower plan to schedule a change.",
  billing_end_date_unavailable: "We couldn't confirm when your paid access ends. Refresh and try again.",
  downgrade_schedule_failed: "Your plan hasn't changed. Try again in a moment.",
  subscription_changed_retry: "Your plan changed while we were loading it. Refresh and try again.",
};

const PROVIDER_HANDOFF_CODES = new Set([
  "provider_cancellation_required",
  "provider_plan_change_requires_provider_update",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function readResponseErrorCode(response: unknown): Promise<string | null> {
  // Not `instanceof Response`: the fetch in the app has its own Response class.
  if (!isRecord(response) || typeof response.json !== "function") return null;
  try {
    const body: unknown = await response.json();
    return isRecord(body) && typeof body.error === "string" ? body.error : null;
  } catch {
    return null;
  }
}

export async function getBillingDowngradeErrorCode(input: {
  data: unknown;
  error: unknown;
}): Promise<string | null> {
  if (isRecord(input.data) && typeof input.data.error === "string") {
    return input.data.error;
  }

  if (!isRecord(input.error)) return null;
  return readResponseErrorCode(input.error.context);
}

export function isBillingProviderHandoffCode(code: string | null): boolean {
  return code !== null && PROVIDER_HANDOFF_CODES.has(code);
}

export function getBillingDowngradeErrorMessage(code: string | null): string {
  if (code && Object.prototype.hasOwnProperty.call(BILLING_DOWNGRADE_ERROR_MESSAGES, code)) {
    return BILLING_DOWNGRADE_ERROR_MESSAGES[code];
  }
  return "Your plan hasn't changed. Check your connection and try again.";
}

export async function openPaystackManageLink(
  getManageLink: () => Promise<{ data: unknown; error: unknown }>,
  openUrl: (url: string) => Promise<void>,
): Promise<boolean> {
  try {
    const { data, error } = await getManageLink();
    if (error || !isRecord(data) || typeof data.url !== "string") return false;

    const url = new URL(data.url);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "paystack.com" ||
      url.username !== "" ||
      url.password !== "" ||
      url.port !== ""
    ) return false;

    await openUrl(url.toString());
    return true;
  } catch {
    return false;
  }
}
