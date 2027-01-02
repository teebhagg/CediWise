import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import { RENT_CATEGORY_NAME, type RentEntry } from "@/utils/moneyProjects/rentAdvance";
import {
  createOutboxMutation, enqueueOutboxMutation, flushOutbox, isTerminalWriteError, loadOutboxQueue,
  removeOutboxDomain, removeOutboxMutation, updateOutboxMutation, type OutboxMutation, type OutboxPolicy,
} from "@/utils/offlineOutbox";
import { supabase } from "@/utils/supabase";
import { withReadTimeout } from "@/utils/withReadTimeout";

export type RentProject = {
  id: string;
  status: "active" | "done" | "stopped";
  monthlyRent: number;
  advanceMonths: number;
  savedBefore: number;
  dueDate: string; // YYYY-MM-DD
  startedAt: string;
  budgetLinkedAt: string | null;
  skippedCycleStart: string | null;
};

const DOMAIN = "money_project";
const READ_TIMEOUT_MS = 10_000;
// Below the API's limit of 1,000 rows, which cuts longer answers short without an error.
const PAGE_SIZE = 500;
const cacheKey = (userId: string) => `@cediwise_money_project:${userId}`;

type ProjectMutation = OutboxMutation & { domain: typeof DOMAIN; kind: "save_money_project"; payload: RentProject };
const isProjectMutation = (item: OutboxMutation): item is ProjectMutation =>
  item.domain === DOMAIN && item.kind === "save_money_project";

const policy: OutboxPolicy<ProjectMutation> = {
  loadQueue: async (userId) => ({ items: (await loadOutboxQueue(userId)).items.filter(isProjectMutation) }),
  updateQueuedMutation: updateOutboxMutation,
  removeQueuedMutation: removeOutboxMutation,
  // Finishing one project must reach the server before the next one starts.
  preserveQueueOrder: true,
  getCurrentUserId: async () => {
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getSession();
    return error ? null : data.session?.user.id ?? null;
  },
  attemptMutation: async (userId, item) => {
    if (!supabase) return { ok: false, error: "Supabase not configured" };
    if (item.userId !== userId) return { ok: false, error: "Invalid project." };
    const p = item.payload;
    // The account can have one active project. While the end of an earlier one has not been sent, the
    // server would refuse this one for good, as if another phone had started it.
    if (p.status === "active" && (await policy.loadQueue(userId)).items.some(({ payload }) => payload.id !== p.id && payload.status !== "active")) {
      return { ok: false, error: "Waiting for the earlier project to close." };
    }
    const { error } = await supabase.from("money_projects").upsert({
      id: p.id, user_id: userId, kind: "rent_advance", status: p.status, monthly_rent: p.monthlyRent,
      advance_months: p.advanceMonths, saved_before: p.savedBefore, due_date: p.dueDate, started_at: p.startedAt,
      budget_linked_at: p.budgetLinkedAt, skipped_cycle_start: p.skippedCycleStart, updated_at: new Date().toISOString(),
    }, { onConflict: "id" });
    if (!error) return { ok: true };
    // 23505: another phone already started one. 23514 and 22P02: values the table will never accept.
    const terminal = isTerminalWriteError(error) || ["23505", "23514", "22P02"].includes(error.code);
    return { ok: false, error: error.message, terminal };
  },
  onTerminalFailure: async (userId, item) => { await removeOutboxMutation(userId, item.id); },
};

function toProject(row: Record<string, unknown>): RentProject {
  return {
    id: String(row.id),
    status: row.status as RentProject["status"],
    monthlyRent: Number(row.monthly_rent),
    advanceMonths: Number(row.advance_months),
    savedBefore: Number(row.saved_before),
    dueDate: String(row.due_date),
    startedAt: String(row.started_at),
    budgetLinkedAt: (row.budget_linked_at as string | null) ?? null,
    skippedCycleStart: (row.skipped_cycle_start as string | null) ?? null,
  };
}

type Cached = { project: RentProject | null; entries: RentEntry[] };

async function readCache(userId: string): Promise<Cached | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(userId));
    return raw ? (JSON.parse(raw) as Cached) : null;
  } catch {
    return null;
  }
}

/** The account's active project, with changes still waiting on this phone applied over the server's row. */
async function fetchProject(userId: string): Promise<RentProject | null> {
  if (!supabase) throw new Error("Supabase not configured");
  const { data, error } = await withReadTimeout(
    supabase.from("money_projects").select("*").eq("user_id", userId).eq("kind", "rent_advance").eq("status", "active"),
    READ_TIMEOUT_MS,
  );
  if (error) throw error;
  const byId = new Map((data ?? []).map((row) => [String(row.id), toProject(row)]));
  for (const item of (await policy.loadQueue(userId)).items) byId.set(item.payload.id, item.payload);
  return [...byId.values()].filter((p) => p.status === "active").sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null;
}

/** Every rent entry since the project began. The budget on the phone only holds recent months. */
async function fetchEntries(userId: string, startedAt: string): Promise<RentEntry[]> {
  if (!supabase) throw new Error("Supabase not configured");
  const categories = await withReadTimeout(
    supabase.from("budget_categories").select("id").eq("user_id", userId).eq("bucket", "savings").eq("name", RENT_CATEGORY_NAME),
    READ_TIMEOUT_MS,
  );
  if (categories.error) throw categories.error;
  const orphaned = `and(category_id.is.null,note.eq."${RENT_CATEGORY_NAME}")`;
  const ids = (categories.data ?? []).map((row) => String(row.id));
  const entries: RentEntry[] = [];
  for (;;) {
    let page = supabase.from("budget_transactions").select("id, amount, cycle_id, occurred_at")
      .eq("user_id", userId).eq("bucket", "savings").gte("occurred_at", startedAt)
      .or(ids.length > 0 ? `category_id.in.(${ids.join(",")}),${orphaned}` : orphaned);
    // Continue after the last id, so an entry deleted meanwhile cannot make the next page skip one.
    const last = entries.at(-1);
    if (last) page = page.gt("id", last.id);
    const { data, error } = await withReadTimeout(page.order("id").limit(PAGE_SIZE), READ_TIMEOUT_MS);
    if (error) throw error;
    entries.push(...(data ?? []).map((row) => ({
      id: String(row.id), amount: Number(row.amount), cycleId: String(row.cycle_id), occurredAt: String(row.occurred_at),
    })));
    if ((data ?? []).length < PAGE_SIZE) return entries;
  }
}

type MoneyProjectsStore = {
  userId: string | null;
  project: RentProject | null;
  /** Rent entries read from the server. Join with the budget on the phone before adding up. */
  entries: RentEntry[];
  /** False until this phone's copy or the server has answered, so a project is never mistaken for none. */
  ready: boolean;
  loadFailed: boolean;
  init: (userId: string | null) => Promise<void>;
  refresh: () => Promise<void>;
  save: (project: RentProject) => Promise<void>;
};

export const useMoneyProjectsStore = create<MoneyProjectsStore>((set, get) => ({
  userId: null, project: null, entries: [], ready: false, loadFailed: false,
  init: async (userId) => {
    if (get().userId !== userId) {
      set({ userId, project: null, entries: [], ready: false, loadFailed: false });
      const cached = userId ? await readCache(userId) : null;
      if (get().userId !== userId) return;
      if (cached) set({ ...cached, ready: true });
    }
    await get().refresh();
  },
  refresh: async () => {
    const { userId } = get();
    if (!userId) return;
    try {
      await flushOutbox(userId, policy);
      const before = get().project;
      const project = await fetchProject(userId);
      const entries = project ? await fetchEntries(userId, project.startedAt) : [];
      // Something was saved on this phone while the read was running: keep that, not the older read.
      if (get().userId !== userId || get().project !== before) return;
      set({ project, entries, ready: true, loadFailed: false });
      await AsyncStorage.setItem(cacheKey(userId), JSON.stringify({ project, entries })).catch(() => undefined);
    } catch {
      if (get().userId === userId) set({ loadFailed: true });
    }
  },
  save: async (project) => {
    const { userId } = get();
    if (!userId) throw new Error("Sign in to save your project.");
    await enqueueOutboxMutation(userId, createOutboxMutation({
      userId, domain: DOMAIN, coalesceKey: `project:${project.id}`, kind: "save_money_project", payload: project,
    }) as ProjectMutation);
    if (get().userId !== userId) return;
    const active = project.status === "active" ? project : null;
    const entries = active && get().project?.id === project.id ? get().entries : [];
    set({ project: active, entries, ready: true });
    await AsyncStorage.setItem(cacheKey(userId), JSON.stringify({ project: active, entries })).catch(() => undefined);
    void get().refresh();
  },
}));

export async function clearMoneyProjectsForDeletedAccount(userId: string): Promise<void> {
  await Promise.all([removeOutboxDomain(userId, DOMAIN), AsyncStorage.removeItem(cacheKey(userId))]);
}
