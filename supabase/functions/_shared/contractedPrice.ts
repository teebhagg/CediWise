/** Resolve a subscriber's last safely evidenced amount for an unchanged plan. */
export type ContractedPriceEvidence = {
  amount_pesewas: number;
  plan_key: string;
  reference: string;
  source: "contract" | "scheduled_contract" | "checkout_intent" | "momo_attempt" | "payment_event";
};

type QueryResult<T> = { data: T | null; error: unknown };
type EventEvidence = { amount_pesewas?: unknown; currency?: unknown; provider_status?: unknown };
type Query = {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  gte(column: string, value: string): Query;
  lte(column: string, value: string): Query;
  in(column: string, values: unknown[]): Query;
  order(column: string, options: { ascending: boolean }): Query;
  limit(count: number): Query;
  maybeSingle(): Promise<QueryResult<Record<string, unknown>>>;
  then<TResult1 = { data: Record<string, unknown>[] | null; error: unknown }, TResult2 = never>(
    onfulfilled?: ((value: { data: Record<string, unknown>[] | null; error: unknown }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
};
export type ContractedPriceAdmin = { from(table: string): unknown };

export async function hasContractPriceRecord(admin: ContractedPriceAdmin, userId: string): Promise<boolean> {
  const { data, error } = await (admin.from("subscription_contract_prices") as Query)
    .select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not verify subscription contract record");
  return !!data;
}

export async function hasPendingContractPriceRecord(
  admin: ContractedPriceAdmin,
  userId: string,
  planKey: string,
): Promise<boolean> {
  const { data, error } = await (admin.from("subscription_contract_prices") as Query)
    .select("pending_plan_key").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not verify pending contract price");
  return data?.pending_plan_key === planKey;
}

export async function hasPaidPeriodRecord(
  admin: ContractedPriceAdmin,
  input: { userId: string; planKey: string; periodStart?: string | null; periodEnd?: string | null },
): Promise<boolean> {
  let query = (admin.from("subscription_paid_periods") as Query)
    .select("reference").eq("user_id", input.userId).eq("plan_key", input.planKey);
  if (input.periodStart && input.periodEnd) {
    query = query.eq("period_start", input.periodStart).eq("period_end", input.periodEnd);
  }
  const { data, error } = await query.limit(1);
  if (error) throw new Error("Could not verify paid-period history");
  return !!data?.length;
}

/** Identify the last established plan without treating every lapse as a same-plan renewal. */
export async function hasRetainedPlanIdentity(
  admin: ContractedPriceAdmin,
  userId: string,
  planKey: string,
  effectiveCadence?: string | null,
): Promise<boolean> {
  const query = (table: string) => admin.from(table) as Query;
  const { data: contract, error } = await query("subscription_contract_prices")
    .select("plan_key,pending_plan_key").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not verify retained subscription plan");
  if (contract) {
    if (effectiveCadence) {
      const pendingPlan = typeof contract.pending_plan_key === "string" ? contract.pending_plan_key : null;
      const effectivePlan = pendingPlan && pendingPlan.endsWith(`_${effectiveCadence}`)
        ? pendingPlan
        : `${String(contract.plan_key).split("_")[0]}_${effectiveCadence}`;
      return planKey === effectivePlan;
    }
    return contract.plan_key === planKey;
  }
  const { data: sub, error: subError } = await query("subscriptions")
    .select("plan,billing_cycle,pending_billing_cycle,current_period_end").eq("user_id", userId).maybeSingle();
  if (subError) throw new Error("Could not verify retained subscription identity");
  if (effectiveCadence && sub) {
    const subscriptionCadence = sub.pending_billing_cycle ?? sub.billing_cycle;
    if (subscriptionCadence === effectiveCadence && planKey === `${sub.plan}_${effectiveCadence}`) return true;
  }
  const { data: proration, error: prorationError } = await query("paystack_checkout_intents")
    .select("reference,plan_key,intent_kind,consumed_at,quoted_period_end").eq("user_id", userId)
    .eq("plan_key", planKey).eq("intent_kind", "immediate_proration").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (prorationError) throw new Error("Could not verify retained proration identity");
  if (proration?.consumed_at && typeof proration.reference === "string" &&
    (!sub?.current_period_end || proration.quoted_period_end === sub.current_period_end) &&
    await appliedToUser(admin, userId, proration.reference)) return true;
  const { data: periods, error: periodError } = await query("subscription_paid_periods")
    .select("reference,plan_key").eq("user_id", userId).order("period_end", { ascending: false }).limit(10);
  if (periodError) throw new Error("Could not verify retained subscription plan");
  for (const period of periods ?? []) {
    if (typeof period.reference !== "string" || !await appliedToUser(admin, userId, period.reference)) continue;
    if (effectiveCadence) return planKey === `${String(period.plan_key).split("_")[0]}_${effectiveCadence}`;
    return period.plan_key === planKey;
  }
  return false;
}

/** A legacy schedule may use the catalogue only for explicit reconfirmation when its prior plan is verified. */
export function canReconfirmLegacyMomoCadencePrice(input: {
  status: string;
  paymentPreference: string | null;
  targetTierMatchesRetainedPlan: boolean;
  targetCadence: string;
  pendingCadence: string | null;
  hasTargetPriceEvidence: boolean;
  hasStoredContract: boolean;
  currentContractIsVerified: boolean;
}): boolean {
  return ["grace_period", "expired"].includes(input.status) &&
    input.paymentPreference === "momo" &&
    input.targetTierMatchesRetainedPlan &&
    input.pendingCadence === input.targetCadence &&
    !input.hasTargetPriceEvidence &&
    (!input.hasStoredContract || input.currentContractIsVerified);
}

function validAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

async function successfulEvents(admin: ContractedPriceAdmin, userId: string, reference: string): Promise<EventEvidence[]> {
  const { data, error } = await (admin.from("subscription_payment_events") as Query)
    .select("amount_pesewas,currency,provider_status").eq("user_id", userId)
    .eq("reference", reference).eq("event_type", "charge.success");
  if (error) throw new Error("Could not verify successful payment events");
  return (data ?? []) as unknown as EventEvidence[];
}

function eventsAgree(events: EventEvidence[], expectedAmount: number): boolean {
  return events.every((event) => event.provider_status === "success" && event.currency === "GHS" && event.amount_pesewas === expectedAmount);
}

async function hasReversal(admin: ContractedPriceAdmin, userId: string, reference: string): Promise<boolean> {
  const { data, error } = await (admin.from("subscription_payment_events") as Query)
    .select("id").eq("user_id", userId).eq("reference", reference)
    .in("event_type", ["refund.pending", "refund.processing", "refund.processed", "charge.dispute.create", "charge.dispute.remind", "charge.dispute.resolve"])
    .limit(1);
  if (error) throw new Error("Could not verify payment reversal status");
  return !!data?.length;
}

async function appliedToUser(admin: ContractedPriceAdmin, userId: string, reference: string): Promise<boolean> {
  const { data, error } = await (admin.from("paystack_applied_charges") as Query)
    .select("reference,user_id").eq("reference", reference).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not verify applied payment");
  return !!data;
}

/** Every returned amount is tied to an exact user, plan and applied transaction. */
export async function resolveContractedPrice(
  admin: ContractedPriceAdmin,
  input: { userId: string; planKey: string; periodStart?: string | null; periodEnd?: string | null; allowContract?: boolean },
): Promise<ContractedPriceEvidence | null> {
  if (input.allowContract === false && (!input.periodStart || !input.periodEnd)) return null;
  const query = (table: string) => admin.from(table) as Query;

  if (input.allowContract !== false) {
    const { data: contract, error } = await query("subscription_contract_prices")
      .select("amount_pesewas,plan_key,last_reference,last_reference_amount_pesewas,pending_plan_key,pending_amount_pesewas,pending_reference,pending_reference_amount_pesewas,pending_effective_at")
      .eq("user_id", input.userId).maybeSingle();
    if (error) throw new Error("Could not verify contracted subscription price");
    if (contract) {
      const isScheduled = contract.plan_key !== input.planKey && contract.pending_plan_key === input.planKey;
      if (contract.plan_key !== input.planKey && !isScheduled) return null;
      const amount = isScheduled ? contract.pending_amount_pesewas : contract.amount_pesewas;
      const reference = isScheduled ? contract.pending_reference : contract.last_reference;
      const backingAmount = isScheduled ? contract.pending_reference_amount_pesewas : contract.last_reference_amount_pesewas;
      if (!validAmount(amount) || typeof reference !== "string" || !validAmount(backingAmount)) return null;
      if (!await appliedToUser(admin, input.userId, reference)) return null;
      const events = await successfulEvents(admin, input.userId, reference);
      if (!eventsAgree(events, backingAmount) || await hasReversal(admin, input.userId, reference)) return null;
      return { amount_pesewas: amount, plan_key: input.planKey, reference, source: isScheduled ? "scheduled_contract" : "contract" };
    }
  }

  const periodsQuery = query("subscription_paid_periods").select("reference,source,plan_key,amount_pesewas")
    .eq("user_id", input.userId).eq("plan_key", input.planKey);
  const periods = input.periodStart && input.periodEnd
    ? periodsQuery.eq("period_start", input.periodStart).eq("period_end", input.periodEnd)
    : periodsQuery;
  const { data: rows, error: periodError } = await periods.order("period_end", { ascending: false }).limit(3);
  if (periodError) throw new Error("Could not verify paid-period evidence");
  if (input.periodStart && input.periodEnd && (rows?.length ?? 0) > 1) return null;

  for (const period of rows ?? []) {
    if (typeof period.reference !== "string") continue;
    if (!await appliedToUser(admin, input.userId, period.reference)) continue;
    if (await hasReversal(admin, input.userId, period.reference)) return null;

    let sourceAmount: number | null = validAmount(period.amount_pesewas) ? period.amount_pesewas : null;
    let source: ContractedPriceEvidence["source"] = "payment_event";
    if (period.source === "checkout_intent") {
      const { data, error } = await query("paystack_checkout_intents")
        .select("amount_pesewas,currency,intent_kind,plan_key,consumed_at")
        .eq("user_id", input.userId).eq("reference", period.reference).maybeSingle();
      if (error) throw new Error("Could not verify checkout payment");
      if (data) {
        if (data.currency !== "GHS" || data.intent_kind !== "immediate_full" || data.plan_key !== input.planKey || !data.consumed_at || !validAmount(data.amount_pesewas)) return null;
        if (sourceAmount !== null && sourceAmount !== data.amount_pesewas) return null;
        sourceAmount = data.amount_pesewas;
        source = "checkout_intent";
      }
    } else if (period.source === "momo_attempt" || period.source === "momo_status") {
      const { data, error } = await query("momo_charge_attempts")
        .select("amount_pesewas,status,plan_key").eq("user_id", input.userId)
        .eq("paystack_reference", period.reference).maybeSingle();
      if (error) throw new Error("Could not verify MoMo payment");
      if (data) {
        if (data.status !== "success" || data.plan_key !== input.planKey) return null;
        if (data.amount_pesewas !== null && data.amount_pesewas !== undefined) {
          if (!validAmount(data.amount_pesewas)) return null;
          if (sourceAmount !== null && sourceAmount !== data.amount_pesewas) return null;
          sourceAmount = data.amount_pesewas;
          source = "momo_attempt";
        }
      }
    }

    const events = await successfulEvents(admin, input.userId, period.reference);
    if (sourceAmount !== null) {
      if (!eventsAgree(events, sourceAmount)) return null;
      return { amount_pesewas: sourceAmount, plan_key: input.planKey, reference: period.reference, source };
    }
    const event = events[0];
    if (event && validAmount(event.amount_pesewas) && eventsAgree(events, event.amount_pesewas)) {
      return { amount_pesewas: event.amount_pesewas, plan_key: input.planKey, reference: period.reference, source: "payment_event" };
    }
    return null;
  }
  return null;
}
