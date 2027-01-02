"use client";

import { Button } from "@/components/ui/button";
import {
  listSupportCaseEvents,
  updateSupportCase,
  type SupportCaseAssignee,
  type SupportCaseEvent,
  type SupportCaseHistoryCursor,
  type SupportCaseRecord,
} from "@/lib/actions/support-cases";
import { requestKeyFor } from "@/lib/request-key";
import {
  SUPPORT_CASE_PRIORITIES,
  SUPPORT_CASE_PRIORITY_LABELS,
  SUPPORT_CASE_REASON_CODES,
  SUPPORT_CASE_REASON_LABELS,
  SUPPORT_CASE_STATUSES,
  SUPPORT_CASE_STATUS_LABELS,
} from "@/lib/support-cases/constants";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

type Props = {
  supportCase: Pick<SupportCaseRecord, "id" | "status" | "priority" | "assignee_user_id" | "reason_code" | "updated_at">;
  assignees: SupportCaseAssignee[];
};

const selectClass = "h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function valueSummary(values: Record<string, unknown> | null, assignees: SupportCaseAssignee[]) {
  if (!values) return "";
  return [
    typeof values.status === "string" ? `Status: ${(SUPPORT_CASE_STATUS_LABELS as Record<string, string>)[values.status] ?? values.status}` : null,
    typeof values.priority === "string" ? `Priority: ${values.priority}` : null,
    Object.hasOwn(values, "assigneeUserId") ? `Assignee: ${typeof values.assigneeUserId === "string"
      ? assignees.find((assignee) => assignee.id === values.assigneeUserId)?.name
        || assignees.find((assignee) => assignee.id === values.assigneeUserId)?.email
        || values.assigneeUserId.slice(0, 8)
      : "unassigned"}` : null,
  ].filter(Boolean).join(" · ");
}

/** Mount with a key that includes `updated_at`, so the choices follow the saved case. */
export function CaseControls({ supportCase, assignees }: Props) {
  const router = useRouter();
  const [status, setStatus] = useState<string>(supportCase.status);
  const [priority, setPriority] = useState<string>(supportCase.priority);
  const [assigneeUserId, setAssigneeUserId] = useState(supportCase.assignee_user_id ?? "");
  const [reasonCode, setReasonCode] = useState<string>(supportCase.reason_code);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<SupportCaseEvent[] | null>(null);
  const [hasMoreEvents, setHasMoreEvents] = useState(false);
  const [historyCursor, setHistoryCursor] = useState<SupportCaseHistoryCursor | null>(null);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [loadingOlderEvents, setLoadingOlderEvents] = useState(false);
  const [isPending, startTransition] = useTransition();
  const historyId = `support-case-history-${supportCase.id}`;

  const changes: { status?: string; priority?: string; assigneeUserId?: string | null } = {};
  if (status !== supportCase.status) changes.status = status;
  if (priority !== supportCase.priority) changes.priority = priority;
  if (assigneeUserId !== (supportCase.assignee_user_id ?? "")) changes.assigneeUserId = assigneeUserId || null;
  const changed = Object.keys(changes).length > 0;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed) return;
    setError(null);
    startTransition(async () => {
      try {
        const request = await requestKeyFor("support-update", { caseId: supportCase.id, updatedAt: supportCase.updated_at, changes, reasonCode });
        await updateSupportCase({ caseId: supportCase.id, requestKey: request.key, changes, reasonCode });
        request.clear();
        router.refresh();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not update the support case.");
      }
    });
  }

  async function loadHistory() {
    setError(null);
    if (events) {
      setEvents(null);
      setHasMoreEvents(false);
      setHistoryCursor(null);
      return;
    }
    setLoadingEvents(true);
    try {
      const result = await listSupportCaseEvents(supportCase.id);
      setEvents(result.data);
      setHasMoreEvents(result.hasMore);
      const lastEvent = result.data.at(-1);
      setHistoryCursor(result.hasMore && lastEvent ? { createdAt: lastEvent.created_at, id: lastEvent.id } : null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load case history.");
    } finally {
      setLoadingEvents(false);
    }
  }

  async function loadOlderHistory() {
    if (loadingOlderEvents) return;
    setError(null);
    setLoadingOlderEvents(true);
    try {
      const result = await listSupportCaseEvents(supportCase.id, historyCursor ?? undefined);
      setEvents((current) => current ? [...current, ...result.data] : result.data);
      setHasMoreEvents(result.hasMore);
      const lastEvent = result.data.at(-1);
      setHistoryCursor(result.hasMore && lastEvent ? { createdAt: lastEvent.created_at, id: lastEvent.id } : null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load older case history.");
    } finally {
      setLoadingOlderEvents(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={save} className="space-y-3">
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Status</span>
          <select className={selectClass} value={status} onChange={(event) => setStatus(event.target.value)}>
            {SUPPORT_CASE_STATUSES.map((value) => <option key={value} value={value}>{SUPPORT_CASE_STATUS_LABELS[value]}</option>)}
          </select>
        </label>
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Priority</span>
          <select className={selectClass} value={priority} onChange={(event) => setPriority(event.target.value)}>
            {SUPPORT_CASE_PRIORITIES.map((value) => <option key={value} value={value}>{SUPPORT_CASE_PRIORITY_LABELS[value]}</option>)}
          </select>
        </label>
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Assigned to</span>
          <select className={selectClass} value={assigneeUserId} onChange={(event) => setAssigneeUserId(event.target.value)}>
            <option value="">Nobody</option>
            {assignees.map((assignee) => <option key={assignee.id} value={assignee.id}>{assignee.name || assignee.email || assignee.id.slice(0, 8)}</option>)}
          </select>
        </label>
        {changed ? (
          <label className="block space-y-1.5 text-sm font-medium">
            <span>Reason for the change</span>
            <select className={selectClass} value={reasonCode} onChange={(event) => setReasonCode(event.target.value)}>
              {SUPPORT_CASE_REASON_CODES.map((value) => <option key={value} value={value}>{SUPPORT_CASE_REASON_LABELS[value]}</option>)}
            </select>
          </label>
        ) : null}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={isPending || !changed}>{isPending ? "Saving…" : "Save change"}</Button>
      </form>
      <div className="border-t pt-3">
        <button type="button" className="text-sm underline underline-offset-4" onClick={loadHistory} disabled={loadingEvents || loadingOlderEvents} aria-expanded={Boolean(events)} aria-controls={historyId}>
          {loadingEvents ? "Loading history…" : events ? `Hide history (${events.length})` : "Load history"}
        </button>
        <div id={historyId} hidden={!events} role="region" aria-label={`History for case ${supportCase.id.slice(0, 8)}`}>
        {events ? <ol className="mt-2 space-y-2 text-xs text-muted-foreground">
          {events.map((event) => <li key={event.id} className="border-t pt-2 first:border-0 first:pt-0">
            <div>{event.event_type === "created" ? "Case opened" : valueSummary(event.new_values, assignees)}</div>
            <div>{SUPPORT_CASE_REASON_LABELS[event.reason_code]} · {event.actor?.name || event.actor?.email || "Former admin"} · {new Date(event.created_at).toLocaleString("en-GB", { timeZone: "Africa/Accra" })}</div>
            {event.event_type === "updated" ? <div>Before: {valueSummary(event.old_values, assignees)}</div> : null}
          </li>)}
        </ol> : null}
        {events && hasMoreEvents ? <button type="button" className="mt-2 text-xs underline underline-offset-4" onClick={loadOlderHistory} disabled={loadingOlderEvents}>
          {loadingOlderEvents ? "Loading older history…" : "Load older history"}
        </button> : null}
        </div>
      </div>
    </div>
  );
}
