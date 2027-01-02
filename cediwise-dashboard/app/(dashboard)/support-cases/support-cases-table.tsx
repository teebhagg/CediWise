"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import {
  createSupportCase,
  listSupportCaseEvents,
  updateSupportCase,
  type SupportCaseAssignee,
  type SupportCaseEvent,
  type SupportCaseHistoryCursor,
  type SupportCaseRecord,
  type SupportCaseStatus,
} from "@/lib/actions/support-cases";
import {
  SUPPORT_CASE_PRIORITIES,
  SUPPORT_CASE_REASON_CODES,
  SUPPORT_CASE_REASON_LABELS,
  SUPPORT_CASE_STATUSES,
} from "@/lib/support-cases/constants";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";

type Props = {
  cases: SupportCaseRecord[];
  total: number;
  page: number;
  perPage: number;
  status?: SupportCaseStatus;
  assignees: SupportCaseAssignee[];
  initialUserId?: string;
  initialFeedbackId?: string;
  initialWebsiteReportId?: string;
};

const selectClass = "h-9 rounded-md border bg-background px-2 text-sm";

function valueSummary(values: Record<string, unknown> | null, assignees: SupportCaseAssignee[]) {
  if (!values) return "";
  return [
    typeof values.status === "string" ? `Status: ${values.status}` : null,
    typeof values.priority === "string" ? `Priority: ${values.priority}` : null,
    Object.hasOwn(values, "assigneeUserId") ? `Assignee: ${typeof values.assigneeUserId === "string"
      ? assignees.find((assignee) => assignee.id === values.assigneeUserId)?.name
        || assignees.find((assignee) => assignee.id === values.assigneeUserId)?.email
        || values.assigneeUserId.slice(0, 8)
      : "unassigned"}` : null,
  ].filter(Boolean).join(" · ");
}

export function SupportCasesTable(props: Props) {
  const { cases, total, page, perPage, status, assignees } = props;
  const router = useRouter();
  const searchParams = useSearchParams();
  const [userId, setUserId] = useState(props.initialUserId ?? "");
  const [feedbackId, setFeedbackId] = useState(props.initialFeedbackId ?? "");
  const [websiteReportId, setWebsiteReportId] = useState(props.initialWebsiteReportId ?? "");
  const [priority, setPriority] = useState("normal");
  const [reasonCode, setReasonCode] = useState("support_request");
  const [requestKeys, setRequestKeys] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function updateParams(updates: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (!value) params.delete(key);
      else params.set(key, value);
    });
    params.set("page", "1");
    router.push(`/support-cases?${params.toString()}`);
  }

  function onPageChange(nextPage: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(nextPage));
    router.push(`/support-cases?${params.toString()}`);
  }

  function onPerPageChange(nextPerPage: number) {
    updateParams({ perPage: String(nextPerPage) });
  }

  function submitNewCase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const input = {
      userId: userId.trim() || null,
      feedbackId: feedbackId.trim() || null,
      websiteReportId: websiteReportId.trim() || null,
      priority,
      reasonCode,
    };
    const requestIdentity = JSON.stringify(input);
    startTransition(async () => {
      let storageKey: string | null = null;
      let requestKey = requestKeys[requestIdentity] ?? crypto.randomUUID();
      try {
        try {
          const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(requestIdentity));
          const digestHex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
          storageKey = `cediwise-support-case:${digestHex}`;
          requestKey = sessionStorage.getItem(storageKey) ?? requestKey;
          sessionStorage.setItem(storageKey, requestKey);
        } catch {
          // Keep retry keys in memory if Web Crypto or session storage is unavailable.
        }
        setRequestKeys((current) => ({ ...current, [requestIdentity]: requestKey }));
        await createSupportCase({
          creationKey: requestKey,
          ...input,
        });
        if (storageKey) {
          try { sessionStorage.removeItem(storageKey); } catch { /* Browser storage may be unavailable. */ }
        }
        setRequestKeys((current) => {
          const next = { ...current };
          delete next[requestIdentity];
          return next;
        });
        setUserId("");
        setFeedbackId("");
        setWebsiteReportId("");
        router.refresh();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not open the support case.");
      }
    });
  }

  return (
    <div className="space-y-5">
      <form onSubmit={submitNewCase} className="space-y-3 rounded-lg border p-4">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="space-y-1 text-sm">
            <span>User ID</span>
            <Input value={userId} onChange={(event) => setUserId(event.target.value)} placeholder="Optional user UUID" />
          </label>
          <label className="space-y-1 text-sm">
            <span>App feedback ID</span>
            <Input value={feedbackId} onChange={(event) => setFeedbackId(event.target.value)} placeholder="Optional feedback UUID" />
          </label>
          <label className="space-y-1 text-sm">
            <span>Website report ID</span>
            <Input value={websiteReportId} onChange={(event) => setWebsiteReportId(event.target.value)} placeholder="Optional report UUID" />
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1 text-sm">
            <span>Priority</span>
            <select className={selectClass} value={priority} onChange={(event) => setPriority(event.target.value)}>
              {SUPPORT_CASE_PRIORITIES.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>Reason</span>
            <select className={selectClass} value={reasonCode} onChange={(event) => setReasonCode(event.target.value)}>
              {SUPPORT_CASE_REASON_CODES.map((value) => <option key={value} value={value}>{SUPPORT_CASE_REASON_LABELS[value]}</option>)}
            </select>
          </label>
          <Button type="submit" disabled={isPending}>{isPending ? "Opening…" : "Open case"}</Button>
        </div>
        <p className="text-xs text-muted-foreground">At least one valid user, app feedback, or website report ID is required.</p>
      </form>

      {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

      <div className="flex items-center justify-between">
        <h2 className="font-medium">Case queue</h2>
        <select
          className={selectClass}
          aria-label="Filter cases by status"
          value={status ?? "all"}
          onChange={(event) => updateParams({ status: event.target.value === "all" ? undefined : event.target.value })}
        >
          <option value="all">All statuses</option>
          {SUPPORT_CASE_STATUSES.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
        </select>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b bg-muted/50 text-left">
              <th className="px-3 py-2">Opened</th><th className="px-3 py-2">Linked record</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Priority</th><th className="px-3 py-2">Assignee</th><th className="px-3 py-2">Reason</th><th className="px-3 py-2">Update / history</th>
            </tr></thead>
            <tbody>
              {cases.length === 0 ? <tr><td colSpan={7} className="h-24 px-4 text-center text-muted-foreground">No support cases found.</td></tr> : cases.map((item) => (
                <SupportCaseRow key={`${item.id}:${item.updated_at}`} item={item} assignees={assignees} onError={setError} onRefresh={() => router.refresh()} />
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} perPage={perPage} total={total} onPageChange={onPageChange} onPerPageChange={onPerPageChange} />
      </div>
    </div>
  );
}

function SupportCaseRow({
  item,
  assignees,
  onError,
  onRefresh,
}: {
  item: SupportCaseRecord;
  assignees: SupportCaseAssignee[];
  onError: (message: string | null) => void;
  onRefresh: () => void;
}) {
  const [status, setStatus] = useState(item.status);
  const [priority, setPriority] = useState<string>(item.priority);
  const [assigneeUserId, setAssigneeUserId] = useState(item.assignee_user_id ?? "");
  const [reasonCode, setReasonCode] = useState("support_request");
  const [events, setEvents] = useState<SupportCaseEvent[] | null>(null);
  const [updateRequestKeys, setUpdateRequestKeys] = useState<Record<string, string>>({});
  const [hasMoreEvents, setHasMoreEvents] = useState(false);
  const [historyCursor, setHistoryCursor] = useState<SupportCaseHistoryCursor | null>(null);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [loadingOlderEvents, setLoadingOlderEvents] = useState(false);
  const [isPending, startTransition] = useTransition();
  const historyId = `support-case-history-${item.id}`;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onError(null);
    const changes: { status?: string; priority?: string; assigneeUserId?: string | null } = {};
    if (status !== item.status) changes.status = status;
    if (priority !== item.priority) changes.priority = priority;
    if (assigneeUserId !== (item.assignee_user_id ?? "")) changes.assigneeUserId = assigneeUserId || null;
    if (Object.keys(changes).length === 0) {
      onError("Choose a case value to change.");
      return;
    }
    const requestIdentity = JSON.stringify({ caseId: item.id, updatedAt: item.updated_at, changes, reasonCode });
    startTransition(async () => {
      let storageKey: string | null = null;
      let requestKey = updateRequestKeys[requestIdentity] ?? crypto.randomUUID();
      try {
        try {
          const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(requestIdentity));
          const digestHex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
          storageKey = `cediwise-support-update:${digestHex}`;
          requestKey = sessionStorage.getItem(storageKey) ?? requestKey;
          sessionStorage.setItem(storageKey, requestKey);
        } catch {
          // Keep the retry key in memory if Web Crypto or session storage is unavailable.
        }
        setUpdateRequestKeys((current) => ({ ...current, [requestIdentity]: requestKey }));
        await updateSupportCase({
          caseId: item.id,
          requestKey,
          changes,
          reasonCode,
        });
        if (storageKey) {
          try { sessionStorage.removeItem(storageKey); } catch { /* Browser storage may be unavailable. */ }
        }
        setUpdateRequestKeys((current) => {
          const next = { ...current };
          delete next[requestIdentity];
          return next;
        });
        onRefresh();
      } catch (cause) {
        onError(cause instanceof Error ? cause.message : "Could not update the support case.");
      }
    });
  }

  async function loadHistory() {
    onError(null);
    if (events) {
      setEvents(null);
      setHasMoreEvents(false);
      setHistoryCursor(null);
      return;
    }
    setLoadingEvents(true);
    try {
      const result = await listSupportCaseEvents(item.id);
      setEvents(result.data);
      setHasMoreEvents(result.hasMore);
      const lastEvent = result.data.at(-1);
      setHistoryCursor(result.hasMore && lastEvent ? { createdAt: lastEvent.created_at, id: lastEvent.id } : null);
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : "Could not load case history.");
    } finally {
      setLoadingEvents(false);
    }
  }

  async function loadOlderHistory() {
    if (loadingOlderEvents) return;
    onError(null);
    setLoadingOlderEvents(true);
    try {
      const result = await listSupportCaseEvents(item.id, historyCursor ?? undefined);
      setEvents((current) => current ? [...current, ...result.data] : result.data);
      setHasMoreEvents(result.hasMore);
      const lastEvent = result.data.at(-1);
      setHistoryCursor(result.hasMore && lastEvent ? { createdAt: lastEvent.created_at, id: lastEvent.id } : null);
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : "Could not load older case history.");
    } finally {
      setLoadingOlderEvents(false);
    }
  }

  const source = item.feedback_id
    ? `Feedback ${item.feedback_id.slice(0, 8)}`
    : item.website_report_id
      ? `Website report ${item.website_report_id.slice(0, 8)}`
      : item.user_id
        ? "User-linked case"
        : item.contact_email
          ? `Email from ${item.contact_name || item.contact_email}`
          : "Linked source removed";

  return (
    <tr className="border-b align-top last:border-0">
      <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{new Date(item.created_at).toLocaleDateString("en-GB", { timeZone: "Africa/Accra" })}</td>
      <td className="px-3 py-3">
        <Link href={`/support-cases/${item.id}`} className="font-medium underline underline-offset-4" aria-label={`Open case ${item.id.slice(0, 8)}: ${source}`}>{source}</Link>
        {item.linkedUser ? <div className="text-xs text-muted-foreground">{item.linkedUser.name || "Linked user"}{item.linkedUser.email ? ` · ${item.linkedUser.email}` : ""}</div> : null}
      </td>
      <td className="px-3 py-3">{item.status.replaceAll("_", " ")}</td>
      <td className="px-3 py-3">{item.priority}</td>
      <td className="px-3 py-3">{item.assignee?.name || (item.assignee ? item.assignee.email : "Unassigned")}</td>
      <td className="px-3 py-3">{SUPPORT_CASE_REASON_LABELS[item.reason_code]}</td>
      <td className="min-w-72 px-3 py-3">
        <form onSubmit={save} className="flex flex-wrap gap-2">
          <select className={selectClass} aria-label={`Case ${item.id.slice(0, 8)} status`} value={status} onChange={(event) => setStatus(event.target.value as SupportCaseStatus)}>
            {SUPPORT_CASE_STATUSES.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
          </select>
          <select className={selectClass} aria-label={`Case ${item.id.slice(0, 8)} priority`} value={priority} onChange={(event) => setPriority(event.target.value)}>
            {SUPPORT_CASE_PRIORITIES.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <select className={selectClass} aria-label={`Case ${item.id.slice(0, 8)} assignee`} value={assigneeUserId} onChange={(event) => setAssigneeUserId(event.target.value)}>
            <option value="">Unassigned</option>
            {assignees.map((assignee) => <option key={assignee.id} value={assignee.id}>{assignee.name || assignee.email || assignee.id.slice(0, 8)}</option>)}
          </select>
          <select className={selectClass} aria-label={`Case ${item.id.slice(0, 8)} change reason`} value={reasonCode} onChange={(event) => setReasonCode(event.target.value)}>
            {SUPPORT_CASE_REASON_CODES.map((value) => <option key={value} value={value}>{SUPPORT_CASE_REASON_LABELS[value]}</option>)}
          </select>
          <Button type="submit" size="sm" variant="outline" disabled={isPending}>{isPending ? "Saving…" : "Save change"}</Button>
        </form>
        <div className="mt-2">
          <button type="button" className="text-xs underline underline-offset-4" onClick={loadHistory} disabled={loadingEvents || loadingOlderEvents} aria-expanded={Boolean(events)} aria-controls={historyId}>
            {loadingEvents ? "Loading history…" : events ? `Hide history (${events.length})` : "Load history"}
          </button>
          <div id={historyId} hidden={!events} role="region" aria-label={`History for case ${item.id.slice(0, 8)}`}>
          {events ? <ol className="mt-2 space-y-2 text-xs text-muted-foreground">
            {events.map((event) => <li key={event.id} className="border-l pl-2">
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
      </td>
    </tr>
  );
}
