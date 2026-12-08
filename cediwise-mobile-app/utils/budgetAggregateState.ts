import type { BudgetBucket } from "../types/budget";

export type BudgetAggregateStatus = "exact" | "stale" | "pending" | "unavailable" | "empty";

export type BudgetAggregateState<T> = {
  /** Null means the value is deliberately withheld, never an inferred zero. */
  value: T | null;
  status: BudgetAggregateStatus;
  revision: string | null;
  checkedAt: string | null;
};

export type BudgetAggregateScope =
  | { kind: "cycle"; cycleId: string }
  | { kind: "bucket"; cycleId: string; bucket: BudgetBucket }
  | { kind: "category"; cycleId: string; categoryId: string }
  | { kind: "month"; month: string; timeZone: string; bucket?: BudgetBucket }
  | { kind: "insights"; range: "1W" | "1M" | "6M" | "1Y"; timeZone: string }
  | { kind: "offline"; cycleId?: string; bucket?: BudgetBucket };

export type BudgetAggregateEntry<T> = {
  scope: BudgetAggregateScope;
  key: string;
  state: BudgetAggregateState<T>;
};

export type BudgetAggregateFacts = {
  cycleId?: string;
  bucket?: BudgetBucket;
  categoryId?: string | null;
  occurredAt?: string;
};

export type BudgetAggregateMutation = {
  entity: "transaction" | "category";
  operation: "create" | "update" | "delete";
  /** Pending means durable but unacknowledged; unresolved means acknowledgement is ambiguous. */
  state: "pending" | "unresolved";
  before?: BudgetAggregateFacts;
  after?: BudgetAggregateFacts;
};

export function budgetAggregateScopeKey(scope: BudgetAggregateScope): string {
  switch (scope.kind) {
    case "cycle":
      return `cycle:${scope.cycleId}`;
    case "bucket":
      return `bucket:${scope.cycleId}:${scope.bucket}`;
    case "category":
      return `category:${scope.cycleId}:${scope.categoryId}`;
    case "month":
      return `month:${scope.month}:${scope.timeZone}:${scope.bucket ?? "all"}`;
    case "insights":
      return `insights:${scope.range}:${scope.timeZone}`;
    case "offline":
      return `offline:${scope.cycleId ?? "all"}:${scope.bucket ?? "all"}`;
  }
}

export function createBudgetAggregateEntry<T>(
  scope: BudgetAggregateScope,
  state: BudgetAggregateState<T>,
): BudgetAggregateEntry<T> {
  return { scope, key: budgetAggregateScopeKey(scope), state };
}

export function createBudgetAggregateState<T>(
  value: T,
  revision: string,
  checkedAt: string,
  empty = false,
): BudgetAggregateState<T> {
  return { value, status: empty ? "empty" : "exact", revision, checkedAt };
}

/** Discards a result whose revision cannot be tied to the requested snapshot. */
export function acceptBudgetAggregateResult<T>(
  result: { value: T; revision: string; checkedAt: string },
  expectedRevision: string,
  empty = false,
): BudgetAggregateState<T> {
  if (result.revision !== expectedRevision) {
    return { value: null, status: "stale", revision: result.revision, checkedAt: result.checkedAt };
  }
  return createBudgetAggregateState(result.value, result.revision, result.checkedAt, empty);
}

export function markBudgetAggregatePending<T>(
  _previous?: BudgetAggregateState<T> | null,
): BudgetAggregateState<T> {
  return { value: null, status: "pending", revision: null, checkedAt: null };
}

export function markBudgetAggregateUnavailable<T>(
  _previous?: BudgetAggregateState<T> | null,
): BudgetAggregateState<T> {
  return { value: null, status: "unavailable", revision: null, checkedAt: null };
}

/** Retains a last-confirmed value for offline display, but never for exact writes. */
export function markBudgetAggregateStale<T>(
  previous: BudgetAggregateState<T> | null | undefined,
): BudgetAggregateState<T> {
  if (!previous || previous.value === null || (previous.status !== "exact" && previous.status !== "empty" && previous.status !== "stale")) {
    return markBudgetAggregateUnavailable<T>();
  }
  return { ...previous, status: "stale" };
}

export function isBudgetAggregateUsable<T>(
  state: BudgetAggregateState<T> | null | undefined,
  expectedRevision?: string,
): state is BudgetAggregateState<T> & { value: T; status: "exact" | "empty" } {
  return !!state && (state.status === "exact" || state.status === "empty") && state.value !== null &&
    (expectedRevision === undefined || state.revision === expectedRevision);
}

/**
 * Totals may be shown while a same-revision re-read is pending: the history
 * revision is unchanged, so the last exact value is still the server's value.
 * Unavailable, pending or other-revision totals must stay hidden.
 */
export function isBudgetAggregateDisplayable<T>(
  state: BudgetAggregateState<T> | null | undefined,
  expectedRevision: string,
): state is BudgetAggregateState<T> & { value: T } {
  return !!state && (state.status === "exact" || state.status === "empty" || state.status === "stale") &&
    state.value !== null && state.revision === expectedRevision;
}

function monthKey(instant: string, timeZone: string): string | null {
  const timestamp = Date.parse(instant);
  if (!Number.isFinite(timestamp)) return null;
  try {
    const parts = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit" }).formatToParts(timestamp);
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    return year && month ? `${year}-${month}` : null;
  } catch {
    return null;
  }
}

function knownFacts(mutation: BudgetAggregateMutation): BudgetAggregateFacts[] {
  return [mutation.before, mutation.after].filter((facts): facts is BudgetAggregateFacts => !!facts);
}

function hasUnknownFact(facts: BudgetAggregateFacts[], field: keyof BudgetAggregateFacts): boolean {
  return facts.length === 0 || facts.some((item) => item[field] === undefined);
}

export function budgetAggregateScopeAffected(
  scope: BudgetAggregateScope,
  mutation: BudgetAggregateMutation,
): boolean {
  if (scope.kind === "insights" || scope.kind === "offline") return true;
  const facts = knownFacts(mutation);

  if (scope.kind === "month") {
    // Category edits can rename or detach rows in any month in the cycle.
    if (mutation.entity === "category") return true;
    if (scope.bucket && !hasUnknownFact(facts, "bucket") && !facts.some((item) => item.bucket === scope.bucket)) return false;
    if (hasUnknownFact(facts, "occurredAt")) return true;
    return facts.some((item) => monthKey(item.occurredAt!, scope.timeZone) === scope.month) ||
      facts.some((item) => monthKey(item.occurredAt!, scope.timeZone) === null);
  }

  if (scope.kind === "cycle") {
    return hasUnknownFact(facts, "cycleId") || facts.some((item) => item.cycleId === scope.cycleId);
  }

  if (scope.kind === "bucket") {
    return hasUnknownFact(facts, "cycleId") || hasUnknownFact(facts, "bucket") ||
      facts.some((item) => item.cycleId === scope.cycleId && item.bucket === scope.bucket);
  }

  // Category mutations may alter a row's label/relationship even without a transaction payload.
  if (mutation.entity === "category") {
    return hasUnknownFact(facts, "cycleId") || facts.some((item) => item.cycleId === scope.cycleId) ||
      hasUnknownFact(facts, "categoryId") || facts.some((item) => item.categoryId === scope.categoryId);
  }
  return hasUnknownFact(facts, "cycleId") || hasUnknownFact(facts, "categoryId") ||
    facts.some((item) => item.cycleId === scope.cycleId && item.categoryId === scope.categoryId);
}

/** Invalidates only registered matching scopes; unknown facts fail closed for each scope kind. */
export function invalidateBudgetAggregateEntries<T>(
  entries: readonly BudgetAggregateEntry<T>[],
  mutation: BudgetAggregateMutation,
): BudgetAggregateEntry<T>[] {
  return entries.map((entry) => {
    if (!budgetAggregateScopeAffected(entry.scope, mutation)) return entry;
    const state = mutation.state === "pending"
      ? markBudgetAggregatePending(entry.state)
      : markBudgetAggregateUnavailable(entry.state);
    return { ...entry, state };
  });
}
