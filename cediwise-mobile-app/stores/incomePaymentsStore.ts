import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import type { CycleIncomeInput } from "@/utils/cycleIncome";
import {
  createOutboxMutation, enqueueOutboxMutation, flushOutbox, isTerminalWriteError, loadOutboxQueue,
  removeOutboxDomain, removeOutboxMutation, updateOutboxMutation, type OutboxMutation, type OutboxPolicy,
} from "@/utils/offlineOutbox";
import { supabase } from "@/utils/supabase";
import { withReadTimeout } from "@/utils/withReadTimeout";

export type IncomePayment = {
  /** Made on the phone, so a retry never records the payment twice. */
  id: string;
  /** "opening" is the money someone had when they started. */
  kind: "payment" | "opening";
  receivedOn: string; // YYYY-MM-DD
  amountReceived: number;
  /** Null when the person does not know. */
  taxWithheld: number | null;
  payer: string | null;
  note: string | null;
  createdAt: string;
};

const DOMAIN = "income_payment";
const READ_TIMEOUT_MS = 10_000;
const PAGE_SIZE = 1_000;
const cacheKey = (userId: string) => `@cediwise_income_payments:${userId}`;

type SaveMutation = OutboxMutation & { domain: typeof DOMAIN; kind: "save_income_payment"; payload: IncomePayment };
type DeleteMutation = OutboxMutation & { domain: typeof DOMAIN; kind: "delete_income_payment"; payload: { id: string } };
type PaymentMutation = SaveMutation | DeleteMutation;
const isPaymentMutation = (item: OutboxMutation): item is PaymentMutation =>
  item.domain === DOMAIN && (item.kind === "save_income_payment" || item.kind === "delete_income_payment");

/** A budget reset still waiting to sync would also delete anything sent before it. */
const resetPending = async (userId: string) =>
  (await loadOutboxQueue(userId)).items.some((item) => item.kind === "reset_budget");

const policy: OutboxPolicy<PaymentMutation> = {
  loadQueue: async (userId) => ({ items: (await loadOutboxQueue(userId)).items.filter(isPaymentMutation) }),
  updateQueuedMutation: updateOutboxMutation,
  removeQueuedMutation: removeOutboxMutation,
  preserveQueueOrder: true,
  getCurrentUserId: async () => {
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getSession();
    return error ? null : data.session?.user.id ?? null;
  },
  attemptMutation: async (userId, item) => {
    if (!supabase) return { ok: false, error: "Supabase not configured" };
    if (item.userId !== userId) return { ok: false, error: "Invalid payment." };
    if (await resetPending(userId)) return { ok: false, error: "Waiting for the budget reset to sync." };
    const table = supabase.from("income_payments");
    const { error } = item.kind === "delete_income_payment"
      ? await table.delete().eq("id", item.payload.id).eq("user_id", userId)
      : await table.upsert({
        id: item.payload.id, user_id: userId, kind: item.payload.kind, received_on: item.payload.receivedOn,
        amount_received: item.payload.amountReceived, tax_withheld: item.payload.taxWithheld,
        payer: item.payload.payer, note: item.payload.note, created_at: item.payload.createdAt,
        updated_at: new Date().toISOString(),
      }, { onConflict: "id" });
    if (!error) return { ok: true };
    // Values the table will never accept, such as a future date.
    const terminal = isTerminalWriteError(error) || ["22023", "23514", "22P02"].includes(error.code);
    return { ok: false, error: error.message, terminal };
  },
  onTerminalFailure: async (userId, item) => {
    await removeOutboxMutation(userId, item.id);
    if (useIncomePaymentsStore.getState().userId === userId) useIncomePaymentsStore.setState({ changeRefused: true });
  },
};

const text = (value: unknown) => (typeof value === "string" ? value : null);

function toPayment(row: Record<string, unknown>): IncomePayment {
  return {
    id: String(row.id),
    kind: row.kind === "opening" ? "opening" : "payment",
    receivedOn: String(row.received_on),
    amountReceived: Number(row.amount_received),
    taxWithheld: row.tax_withheld == null ? null : Number(row.tax_withheld),
    payer: text(row.payer),
    note: text(row.note),
    createdAt: String(row.created_at),
  };
}

function toMonth(row: Record<string, unknown>): CycleIncomeInput {
  const confirmed = row.carried_in_confirmed == null ? null : Number(row.carried_in_confirmed);
  return {
    id: String(row.cycle_id),
    startDate: String(row.start_date),
    endDate: String(row.end_date),
    incomeMode: "variable",
    incomeTarget: Number(row.plan_income),
    // Nothing is carried into the first month, or into one that follows a fixed-pay month.
    carriedInConfirmed: confirmed ?? (row.starts_fresh === true ? 0 : null),
    used: Number(row.used),
    entryCount: Number(row.entries),
  };
}

const newestFirst = (a: IncomePayment, b: IncomePayment) =>
  b.receivedOn.localeCompare(a.receivedOn) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);

/** Varying-pay months on the server. Empty for everyone on a fixed salary. */
async function fetchMonths(): Promise<CycleIncomeInput[]> {
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await withReadTimeout(supabase.rpc("read_variable_income_state"), READ_TIMEOUT_MS);
  if (error) throw error;
  const months = (data as { months?: unknown } | null)?.months;
  if (!Array.isArray(months)) throw new Error("Unexpected income response");
  return (months as Record<string, unknown>[]).map(toMonth);
}

/** Every payment, with changes still waiting on this phone applied over the server's rows. */
async function fetchPayments(userId: string): Promise<IncomePayment[]> {
  if (!supabase) throw new Error("Supabase not configured");
  const byId = new Map<string, IncomePayment>();
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await withReadTimeout(
      supabase.from("income_payments").select("*").eq("user_id", userId).order("id").range(from, from + PAGE_SIZE - 1),
      READ_TIMEOUT_MS,
    );
    if (error) throw error;
    for (const row of data ?? []) byId.set(String(row.id), toPayment(row));
    if ((data ?? []).length < PAGE_SIZE) break;
  }
  for (const item of (await policy.loadQueue(userId)).items) {
    if (item.kind === "delete_income_payment") byId.delete(item.payload.id);
    else byId.set(item.payload.id, item.payload);
  }
  return [...byId.values()].sort(newestFirst);
}

type Cached = { payments: IncomePayment[]; months: CycleIncomeInput[]; complete?: boolean };

async function readCache(userId: string): Promise<Cached | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(userId));
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}

type IncomePaymentsStore = {
  userId: string | null;
  payments: IncomePayment[];
  /** What the server last said about each varying-pay month. Redo the sums before showing them. */
  months: CycleIncomeInput[];
  /** False until this phone's copy or the server has answered. */
  ready: boolean;
  /** The whole list has been read from the server, now or earlier. Until then, payments may be missing. */
  complete: boolean;
  loadFailed: boolean;
  /** The server will never accept a change made here, so it was dropped. */
  changeRefused: boolean;
  init: (userId: string | null) => Promise<void>;
  refresh: () => Promise<void>;
  save: (payment: IncomePayment) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

export const useIncomePaymentsStore = create<IncomePaymentsStore>((set, get) => {
  const change = async (mutation: PaymentMutation, apply: (payments: IncomePayment[]) => IncomePayment[]) => {
    const { userId } = mutation;
    await enqueueOutboxMutation(userId, mutation);
    if (get().userId !== userId) return;
    const payments = apply(get().payments).sort(newestFirst);
    set({ payments, changeRefused: false });
    await AsyncStorage.setItem(cacheKey(userId), JSON.stringify({ payments, months: get().months, complete: get().complete })).catch(() => undefined);
    void get().refresh();
  };
  const signedInUser = () => {
    const { userId } = get();
    if (!userId) throw new Error("Sign in to save your income.");
    return userId;
  };

  return {
    userId: null, payments: [], months: [], ready: false, complete: false, loadFailed: false, changeRefused: false,
    init: async (userId) => {
      if (get().userId !== userId) {
        set({ userId, payments: [], months: [], ready: false, complete: false, loadFailed: false, changeRefused: false });
        const cached = userId ? await readCache(userId) : null;
        if (get().userId !== userId) return;
        if (cached) set({ ...cached, ready: true, complete: cached.complete === true });
      }
      await get().refresh();
    },
    refresh: async () => {
      const { userId } = get();
      if (!userId) return;
      try {
        await flushOutbox(userId, policy);
        // The server still has what the person just cleared.
        if (await resetPending(userId)) return;
        const before = get().payments;
        const months = await fetchMonths();
        const payments = months.length > 0 || before.length > 0 ? await fetchPayments(userId) : [];
        // Something was saved on this phone while the read was running: keep that, not the older read.
        if (get().userId !== userId || get().payments !== before) return;
        set({ payments, months, ready: true, complete: true, loadFailed: false });
        await AsyncStorage.setItem(cacheKey(userId), JSON.stringify({ payments, months, complete: true })).catch(() => undefined);
      } catch {
        if (get().userId === userId) set({ loadFailed: true });
      }
    },
    save: async (payment) => {
      const mutation = createOutboxMutation({
        userId: signedInUser(), domain: DOMAIN, coalesceKey: `payment:${payment.id}`, kind: "save_income_payment", payload: payment,
      }) as SaveMutation;
      await change(mutation, (payments) => [payment, ...payments.filter((item) => item.id !== payment.id)]);
    },
    remove: async (id) => {
      const mutation = createOutboxMutation({
        userId: signedInUser(), domain: DOMAIN, coalesceKey: `payment:${id}`, kind: "delete_income_payment", payload: { id },
      }) as DeleteMutation;
      await change(mutation, (payments) => payments.filter((item) => item.id !== id));
    },
  };
});

/** Forgets payments on this phone after a budget reset or account deletion. */
export async function clearIncomePaymentsLocal(userId: string): Promise<void> {
  await Promise.all([removeOutboxDomain(userId, DOMAIN), AsyncStorage.removeItem(cacheKey(userId))]);
  if (useIncomePaymentsStore.getState().userId === userId) {
    useIncomePaymentsStore.setState({ payments: [], months: [], ready: false, complete: false, loadFailed: false, changeRefused: false });
  }
}
