/**
 * Paystack's charge payloads carry no subscription code, and an abandoned popup
 * sends no webhook, so both facts have to be asked for.
 */
type Fetch = typeof fetch;
type Json = Record<string, any>;

const api = (path: string, secretKey: string, fetchImpl: Fetch) =>
  fetchImpl(`https://api.paystack.co${path}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
    signal: AbortSignal.timeout(8_000),
  });

/** Webhooks send `plan` as an object; verify responses send a string plus `plan_object`. */
export function chargePlanCode(data: Json | null | undefined): string | undefined {
  const code = data?.plan?.plan_code ?? data?.plan_object?.plan_code ?? data?.plan;
  return typeof code === "string" && code.startsWith("PLN_") ? code : undefined;
}

/** Verify the amount and plan on the provider subscription bound to this user. */
export async function fetchBoundSubscriptionAmount(
  secretKey: string,
  subscriptionCode: string,
  planCode: string,
  expectedCadence: "monthly" | "quarterly" | "yearly",
  fetchImpl: Fetch = fetch,
): Promise<number | null> {
  const response = await api(`/subscription/${encodeURIComponent(subscriptionCode)}`, secretKey, fetchImpl);
  if (!response.ok) throw new Error(`Paystack subscription lookup failed: ${response.status}`);
  const body = await response.json();
  const subscription = body?.data;
  const amount = subscription?.amount;
  if (body?.status !== true || subscription?.subscription_code !== subscriptionCode ||
    subscription?.plan?.plan_code !== planCode || subscription?.plan?.currency !== "GHS" ||
    subscription?.plan?.interval !== (expectedCadence === "yearly" ? "annually" : expectedCadence) ||
    !Number.isSafeInteger(amount) || amount <= 0) return null;
  return amount;
}

/** The customer's live subscriptions that match this charge, newest first. */
export async function findChargeSubscriptions(
  secretKey: string,
  charge: Json,
  fetchImpl: Fetch = fetch,
): Promise<{ code: string; createdAt: number }[]> {
  const planCode = chargePlanCode(charge);
  const customerId = charge.customer?.id;
  if (!planCode || !customerId) return [];
  const response = await api(`/subscription?customer=${encodeURIComponent(customerId)}&perPage=100`, secretKey, fetchImpl);
  if (!response.ok) throw new Error(`Paystack subscription lookup failed: ${response.status}`);
  const rows: Json[] = (await response.json())?.data ?? [];
  const authorization = charge.authorization?.authorization_code;
  return rows
    .filter((row) =>
      /^SUB_[A-Za-z0-9]+$/.test(row.subscription_code ?? "") &&
      row.plan?.plan_code === planCode &&
      row.customer?.id === customerId &&
      (row.status === "active" || row.status === "non-renewing") &&
      (!authorization || !row.authorization?.authorization_code ||
        row.authorization.authorization_code === authorization)
    )
    .map((row) => ({ code: row.subscription_code as string, createdAt: Date.parse(row.createdAt) }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** True only when Paystack returns a terminal failed/abandoned status; any doubt keeps the checkout reserved. */
export async function isCheckoutAbandoned(
  secretKey: string,
  reference: string,
  fetchImpl: Fetch = fetch,
): Promise<boolean> {
  try {
    const response = await api(`/transaction/verify/${encodeURIComponent(reference)}`, secretKey, fetchImpl);
    const body = await response.json();
    // The transaction can be between quote creation and Paystack initialization.
    // A not-found response is therefore not proof that the reference cannot still be used.
    if (!response.ok) return false;
    return body?.data?.status === "abandoned" || body?.data?.status === "failed";
  } catch {
    return false;
  }
}

/** The codes Paystack may still charge, or null when any of them could not be checked. */
export async function liveSubscriptionCodes(
  secretKey: string,
  codes: readonly string[],
  fetchImpl: Fetch = fetch,
): Promise<string[] | null> {
  try {
    const states = await Promise.all(codes.map(async (code) => {
      const response = await api(`/subscription/${encodeURIComponent(code)}`, secretKey, fetchImpl);
      const data = (await response.json())?.data;
      if (!response.ok || data?.subscription_code !== code) throw new Error("unverified");
      return { code, live: data.status === "active" || data.status === "attention" };
    }));
    return states.filter((state) => state.live).map((state) => state.code);
  } catch {
    return null;
  }
}

/** Why a new payment must be refused, or null. An unchecked card plan refuses too. */
export async function blockedByLiveCard(
  admin: any,
  secretKey: string | undefined,
  userId: string,
  fetchImpl: Fetch = fetch,
): Promise<"card_subscription_active" | "card_subscription_unverified" | null> {
  const [row, bound] = await Promise.all([
    admin.from("subscriptions").select("paystack_subscription_code").eq("user_id", userId).maybeSingle(),
    admin.from("paystack_recurring_bindings").select("subscription_code").eq("user_id", userId).limit(20),
  ]);
  if (row.error || bound.error) return "card_subscription_unverified";
  const codes = [...new Set<string>(
    [row.data?.paystack_subscription_code, ...(bound.data ?? []).map((b: Json) => b.subscription_code)].filter(Boolean),
  )];
  if (!codes.length) return null;
  const live = secretKey ? await liveSubscriptionCodes(secretKey, codes, fetchImpl) : null;
  if (!live) return "card_subscription_unverified";
  return live.length ? "card_subscription_active" : null;
}

/** Stops billing on every code. False when any could not be confirmed stopped. */
export async function cancelSubscriptions(
  secretKey: string,
  codes: readonly string[],
  fetchImpl: Fetch = fetch,
): Promise<boolean> {
  try {
    for (const code of codes) {
      const response = await api(`/subscription/${encodeURIComponent(code)}`, secretKey, fetchImpl);
      const data = (await response.json())?.data;
      if (!response.ok || data?.subscription_code !== code) return false;
      // "non-renewing", "cancelled" and "completed" will not charge again.
      if (data.status !== "active" && data.status !== "attention") continue;
      const disabled = await fetchImpl("https://api.paystack.co/subscription/disable", {
        method: "POST",
        headers: { Authorization: `Bearer ${secretKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ code, token: data.email_token }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!disabled.ok || (await disabled.json())?.status !== true) return false;
    }
    return true;
  } catch {
    return false;
  }
}
