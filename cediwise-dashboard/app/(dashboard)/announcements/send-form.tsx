"use client";

import { formatAccraTime } from "@/lib/emails/labels";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  confirmAnnouncementCampaign,
  getAnnouncementPreviewAudience,
  previewAnnouncementCampaign,
  searchAnnouncementUsers,
  type AnnouncementAudienceSearchResult,
  type AnnouncementPreviewAudience,
  type AnnouncementPreview,
} from "@/lib/actions/announcements";
import type { AnnouncementUserFilters } from "@/lib/announcements/audience";
import { OUTREACH, type OutreachKey } from "@/lib/outreach/messages";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useUserSelection } from "../users/selection-store";

type AudienceMode = "all" | "outdated" | "selected" | "filters";

type SearchUser = AnnouncementAudienceSearchResult["users"][number];

export function AnnouncementComposer({
  targetedAudienceEnabled,
  minimumAppVersion,
  startWithSelectedUsers = false,
  startWithOutdatedDevices = false,
  startWithMessage = startWithOutdatedDevices ? "old_version" : undefined,
}: {
  targetedAudienceEnabled: boolean;
  minimumAppVersion: string | null;
  /** Start with the people ticked on the Users page. */
  startWithSelectedUsers?: boolean;
  /** Start with a reminder to everyone on an older app version. */
  startWithOutdatedDevices?: boolean;
  /** Start from the message written for a customer group. */
  startWithMessage?: OutreachKey;
}) {
  const seeded = startWithSelectedUsers && targetedAudienceEnabled;
  const ready = startWithMessage ? OUTREACH[startWithMessage].push : { title: "", body: "", deepLink: "" };
  const router = useRouter();
  const previewKey = useRef<string | null>(null);
  const previewRequestRevision = useRef(0);
  const [title, setTitle] = useState(ready.title);
  const [body, setBody] = useState(ready.body);
  const [deepLink, setDeepLink] = useState(ready.deepLink);
  const [audienceMode, setAudienceMode] = useState<AudienceMode>(seeded ? "selected" : startWithOutdatedDevices ? "outdated" : "all");
  const [filters, setFilters] = useState<AnnouncementUserFilters>({});
  const [query, setQuery] = useState("");
  const [searchPage, setSearchPage] = useState(1);
  const [searchResult, setSearchResult] = useState<AnnouncementAudienceSearchResult>({ users: [], total: 0 });
  const [searchLoading, setSearchLoading] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(
    () => new Set(seeded ? Object.keys(useUserSelection.getState().selected) : []),
  );
  const [preview, setPreview] = useState<AnnouncementPreview | null>(null);
  const [previewAudience, setPreviewAudience] = useState<AnnouncementPreviewAudience | null>(null);
  const [previewAudiencePage, setPreviewAudiencePage] = useState(1);
  const [previewAudienceLoading, setPreviewAudienceLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  // Sending has started, so the rest is resumed from the campaign and not confirmed again.
  const [started, setStarted] = useState(false);
  const [expiredPreviewCampaignId, setExpiredPreviewCampaignId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const expiresAtMs = preview?.expiresAt ? Date.parse(preview.expiresAt) : Number.NaN;
  const previewExpired = Boolean(preview?.campaignId) && (
    !Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now() || expiredPreviewCampaignId === preview?.campaignId
  );

  useEffect(() => {
    const campaignId = preview?.campaignId;
    if (!campaignId) {
      setExpiredPreviewCampaignId(null);
      return;
    }

    const expiresAt = preview?.expiresAt ? Date.parse(preview.expiresAt) : Number.NaN;
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      setExpiredPreviewCampaignId(campaignId);
      return;
    }

    setExpiredPreviewCampaignId(null);
    let timeout: number | undefined;
    const markExpiredWhenDue = () => {
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) {
        setExpiredPreviewCampaignId(campaignId);
        return;
      }
      timeout = window.setTimeout(markExpiredWhenDue, Math.min(remaining, 2_147_483_647));
    };
    markExpiredWhenDue();
    return () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
  }, [preview?.campaignId, preview?.expiresAt]);

  useEffect(() => {
    const campaignId = preview?.audienceType === "selected_group" ? preview.campaignId : null;
    if (!campaignId) {
      setPreviewAudience(null);
      setPreviewAudienceLoading(false);
      return;
    }

    let active = true;
    setPreviewAudienceLoading(true);
    getAnnouncementPreviewAudience(campaignId, previewAudiencePage)
      .then((result) => {
        if (active) setPreviewAudience(result);
      })
      .catch((cause: unknown) => {
        if (active) {
          setPreviewAudience(null);
          setError(cause instanceof Error ? cause.message : "Could not load audience snapshot");
        }
      })
      .finally(() => {
        if (active) setPreviewAudienceLoading(false);
      });
    return () => {
      active = false;
    };
  }, [preview?.audienceType, preview?.campaignId, previewAudiencePage]);

  useEffect(() => {
    if (audienceMode !== "selected" || !targetedAudienceEnabled || query.trim().length < 3) {
      setSearchResult({ users: [], total: 0 });
      setSearchLoading(false);
      return;
    }
    setSearchResult({ users: [], total: 0 });
    setSearchLoading(true);
    let active = true;
    const timer = setTimeout(() => {
      searchAnnouncementUsers(query, searchPage)
        .then((result) => {
          if (active) setSearchResult(result);
        })
        .catch((cause: unknown) => {
          if (active) {
            setSearchResult({ users: [], total: 0 });
            setError(cause instanceof Error ? cause.message : "Could not search users");
          }
        })
        .finally(() => {
          if (active) setSearchLoading(false);
        });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [audienceMode, query, searchPage, targetedAudienceEnabled]);

  const selectedIds = useMemo(() => [...selectedUsers].sort(), [selectedUsers]);
  const normalizedFilters = useMemo(() => {
    const entries = Object.entries(filters).filter(([, value]) => value !== undefined && value !== "");
    return Object.fromEntries(entries) as AnnouncementUserFilters;
  }, [filters]);

  function clearPreview() {
    previewRequestRevision.current += 1;
    setPreviewLoading(false);
    setPreview(null);
    setStarted(false);
    setPreviewAudience(null);
    setPreviewAudiencePage(1);
    setExpiredPreviewCampaignId(null);
    previewKey.current = null;
    setStatusMessage(null);
  }

  function changeAudienceMode(mode: AudienceMode) {
    setAudienceMode(mode);
    clearPreview();
    setError(null);
  }

  async function handlePreview(event?: React.FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const requestRevision = ++previewRequestRevision.current;
    if (preview) {
      previewKey.current = null;
      setPreview(null);
      setStarted(false);
    }
    setError(null);
    setStatusMessage(null);
    setPreviewLoading(true);
    try {
      const idempotencyKey = previewKey.current ?? crypto.randomUUID();
      previewKey.current = idempotencyKey;
      const audience = audienceMode === "all" || audienceMode === "outdated"
        ? { type: audienceMode }
        : audienceMode === "selected"
          ? { type: "selected", userIds: selectedIds }
          : { type: "filters", filters: normalizedFilters };
      const result = await previewAnnouncementCampaign({
        title,
        body,
        deepLink,
        audience,
        idempotencyKey,
      });
      if (previewRequestRevision.current === requestRevision) {
        setPreviewAudiencePage(1);
        setPreviewAudience(null);
        setPreview(result);
      }
    } catch (cause) {
      if (previewRequestRevision.current === requestRevision) {
        const message = cause instanceof Error ? cause.message : "Could not create campaign preview";
        if (message.includes("belongs to a deleted campaign")) previewKey.current = null;
        setError(message);
      }
    } finally {
      if (previewRequestRevision.current === requestRevision) setPreviewLoading(false);
    }
  }

  async function handleConfirm() {
    if (!preview?.campaignId || !preview.canConfirm || previewExpired || started) return;
    setConfirmLoading(true);
    setError(null);
    setStatusMessage(null);
    try {
      const result = await confirmAnnouncementCampaign(preview.campaignId);
      if (result.error) {
        if (result.previewInvalidated) {
          clearPreview();
          setStatusMessage(`${result.error} Review the audience and create a fresh preview before sending.`);
        } else {
          setStatusMessage(result.error);
        }
      } else if (result.accepted === undefined) {
        // Already confirmed once, for example when the first answer was lost.
        setStarted(true);
        setStatusMessage(`Campaign status: ${result.status}. Open it in Recent campaigns to see the results.`);
      } else {
        setStarted(true);
        const providerAccepted = result.accepted;
        const parts = [`Campaign status: ${result.status}.`, `Provider accepted ${providerAccepted} device${providerAccepted === 1 ? "" : "s"}.`];
        if (result.rejected) parts.push(`${result.rejected} rejected.`);
        if (result.skipped) parts.push(`${result.skipped} skipped.`);
        const remaining = preview.eligibleDeviceCount
          - providerAccepted - (result.rejected ?? 0) - (result.skipped ?? 0) - (result.unknown ?? 0);
        if (result.status === "partial" && remaining > 0) {
          parts.push(`${remaining} still to send. Open this campaign in Recent campaigns to continue.`);
        }
        if (result.unknown) parts.push(`${result.unknown} with unknown provider outcome; these will not be resent automatically.`);
        setStatusMessage(parts.join(" "));
      }
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not confirm campaign");
    } finally {
      setConfirmLoading(false);
    }
  }

  function toggleUser(user: SearchUser, checked: boolean) {
    setSelectedUsers((current) => {
      const next = new Set(current);
      if (checked) {
        if (next.size >= 1_000 && !next.has(user.id)) {
          setError("You can select up to 1,000 users per campaign.");
          return current;
        }
        next.add(user.id);
      } else {
        next.delete(user.id);
      }
      setError(null);
      return next;
    });
    clearPreview();
  }

  function updateFilter<K extends keyof AnnouncementUserFilters>(key: K, value: AnnouncementUserFilters[K] | undefined) {
    setFilters((current) => ({ ...current, [key]: value }));
    clearPreview();
  }

  return (
    <form onSubmit={handlePreview} className="space-y-4">
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      {statusMessage && <p className="text-sm text-success" role="status" aria-live="polite">{statusMessage}</p>}

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="announcement-title">Title</FieldLabel>
          <Input
            id="announcement-title"
            value={title}
            onChange={(event) => { setTitle(event.target.value); clearPreview(); }}
            placeholder="Budget reminder"
            required
            maxLength={120}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="announcement-body">Body</FieldLabel>
          <textarea
            id="announcement-body"
            value={body}
            onChange={(event) => { setBody(event.target.value); clearPreview(); }}
            placeholder="Remember to track your expenses today."
            required
            maxLength={500}
            className="min-h-24 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="announcement-deeplink">Deep link (optional)</FieldLabel>
          <Input
            id="announcement-deeplink"
            value={deepLink}
            onChange={(event) => { setDeepLink(event.target.value); clearPreview(); }}
            placeholder="/expenses"
          />
        </Field>
      </FieldGroup>

      <fieldset className="space-y-3 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Audience</legend>
        <label className="flex items-start gap-3 text-sm">
          <input type="radio" name="announcement-audience" checked={audienceMode === "all"} onChange={() => changeAudienceMode("all")} />
          <span><span className="font-medium">All users with active registered devices</span><span className="block text-muted-foreground">The campaign also appears in every signed-in user’s Updates inbox.</span></span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="radio" name="announcement-audience" checked={audienceMode === "outdated"} onChange={() => changeAudienceMode("outdated")} />
          <span><span className="font-medium">Devices on an older app version</span><span className="block text-muted-foreground">Only devices below the latest version set in App Updates. Push only; it does not appear in the Updates inbox.</span></span>
        </label>
        <label className={`flex items-start gap-3 text-sm ${targetedAudienceEnabled ? "" : "opacity-60"}`}>
          <input type="radio" name="announcement-audience" checked={audienceMode === "selected"} disabled={!targetedAudienceEnabled} onChange={() => changeAudienceMode("selected")} />
          <span><span className="font-medium">Selected users</span><span className="block text-muted-foreground">Search and select users across result pages.</span></span>
        </label>
        <label className={`flex items-start gap-3 text-sm ${targetedAudienceEnabled ? "" : "opacity-60"}`}>
          <input type="radio" name="announcement-audience" checked={audienceMode === "filters"} disabled={!targetedAudienceEnabled} onChange={() => changeAudienceMode("filters")} />
          <span><span className="font-medium">Users matching filters</span><span className="block text-muted-foreground">Matches are captured once for this campaign.</span></span>
        </label>
        {!targetedAudienceEnabled && (
          <p className="text-xs text-muted-foreground" role="note">
            Selected-user campaigns are disabled until the compatible mobile inbox release and server minimum-version setting are enabled.
          </p>
        )}
      </fieldset>

      {audienceMode === "selected" && targetedAudienceEnabled && (
        <div className="space-y-3 rounded-lg border p-4">
          <label htmlFor="announcement-user-search" className="text-sm font-medium">Find users</label>
          <Input
            id="announcement-user-search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSearchPage(1);
              setSearchResult({ users: [], total: 0 });
              setSearchLoading(event.target.value.trim().length >= 3);
              setError(null);
              clearPreview();
            }}
            placeholder="Search name, email, phone, or ID (3 characters minimum)"
          />
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {selectedIds.length} selected of 1,000 maximum{minimumAppVersion ? ` · minimum app version ${minimumAppVersion}` : ""}
            {query.trim().length >= 3 ? ` · ${searchLoading ? "Searching users…" : `${searchResult.total} matching users`}` : ""}
          </p>
          {selectedIds.length > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => { setSelectedUsers(new Set()); clearPreview(); }}>
              Clear selected users
            </Button>
          ) : null}
          {selectedIds.length > 1_000 ? (
            <p className="text-sm text-destructive" role="alert">Push can go to at most 1,000 people at a time. Select fewer on the Users page.</p>
          ) : null}
          {!searchLoading && query.trim().length >= 3 && searchResult.users.length === 0 ? (
            <p className="text-sm text-muted-foreground">No matching users found.</p>
          ) : null}
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {searchResult.users.map((user) => (
              <label key={user.id} className="flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm">
                <input
                  type="checkbox"
                  checked={selectedUsers.has(user.id)}
                  onChange={(event) => toggleUser(user, event.target.checked)}
                  aria-label={`Select ${user.label}, ${user.contactHint}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{user.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{user.contactHint}</span>
                </span>
                <span className="text-right text-xs text-muted-foreground">
                  {user.compatibleDeviceCount} compatible device{user.compatibleDeviceCount === 1 ? "" : "s"}
                  {user.activeDeviceCount > user.compatibleDeviceCount ? <span className="block">{user.activeDeviceCount - user.compatibleDeviceCount} excluded</span> : null}
                </span>
              </label>
            ))}
          </div>
          {searchResult.total > 20 && (
            <div className="flex items-center justify-between text-sm">
              <Button type="button" variant="outline" size="sm" disabled={searchPage <= 1 || searchLoading} onClick={() => { setSearchResult({ users: [], total: 0 }); setSearchLoading(true); setSearchPage((page) => page - 1); }}>Previous</Button>
              <span>Page {searchPage} of {Math.ceil(searchResult.total / 20)}</span>
              <Button type="button" variant="outline" size="sm" disabled={searchPage >= Math.ceil(searchResult.total / 20) || searchLoading} onClick={() => { setSearchResult({ users: [], total: 0 }); setSearchLoading(true); setSearchPage((page) => page + 1); }}>Next</Button>
            </div>
          )}
        </div>
      )}

      {audienceMode === "filters" && targetedAudienceEnabled && (
        <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm">Search
            <Input value={filters.search ?? ""} onChange={(event) => updateFilter("search", event.target.value.trim() ? event.target.value : undefined)} placeholder="Name, email, phone, or ID" />
          </label>
          <label className="space-y-1 text-sm">Profile setup
            <select className="h-10 w-full rounded-md border bg-background px-3" value={filters.profileStatus ?? "all"} onChange={(event) => updateFilter("profileStatus", event.target.value === "all" ? undefined : event.target.value as AnnouncementUserFilters["profileStatus"])}>
              <option value="all">All profiles</option><option value="complete">Setup complete</option><option value="incomplete">Setup incomplete</option><option value="missing">No profile</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">Subscription tier
            <select className="h-10 w-full rounded-md border bg-background px-3" value={filters.tier ?? "all"} onChange={(event) => updateFilter("tier", event.target.value === "all" ? undefined : event.target.value as AnnouncementUserFilters["tier"])}>
              <option value="all">All tiers</option><option value="free">Free</option><option value="budget">Budget</option><option value="sme">SME</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">Subscription status
            <select className="h-10 w-full rounded-md border bg-background px-3" value={filters.subscriptionStatus ?? "all"} onChange={(event) => updateFilter("subscriptionStatus", event.target.value === "all" ? undefined : event.target.value as AnnouncementUserFilters["subscriptionStatus"])}>
              <option value="all">All statuses</option><option value="active">Active</option><option value="trial">Trial</option><option value="expired">Expired</option><option value="canceled">Canceled</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">Inactive for
            <select className="h-10 w-full rounded-md border bg-background px-3" value={filters.inactiveDays ?? "all"} onChange={(event) => updateFilter("inactiveDays", event.target.value === "all" ? undefined : Number(event.target.value) as AnnouncementUserFilters["inactiveDays"])}>
              <option value="all">Any activity</option><option value="15">15 days</option><option value="30">30 days</option><option value="45">45 days</option><option value="60">60 days</option><option value="75">75 days</option><option value="90">90 days</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">App version
            <select className="h-10 w-full rounded-md border bg-background px-3" value={filters.versionStatus ?? "all"} onChange={(event) => updateFilter("versionStatus", event.target.value === "all" ? undefined : event.target.value as AnnouncementUserFilters["versionStatus"])}>
              <option value="all">Any version</option><option value="current">Current</option><option value="outdated">Outdated</option><option value="unknown">Unknown</option>
            </select>
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-2">Filters combine with AND. Matches are snapshotted once when previewed. The audience is limited to 1,000 matched users.</p>
        </div>
      )}

      {preview && (
        <section className="space-y-3 rounded-lg border bg-muted/20 p-4" aria-labelledby="announcement-preview-title">
          <h3 id="announcement-preview-title" className="font-medium">Review campaign before sending</h3>
          {previewExpired ? (
            <p className="text-sm text-destructive" role="alert">This preview expired. Create a fresh preview to review the current audience before sending.</p>
          ) : (
            <p className="text-sm text-muted-foreground">This snapshot expires {preview.expiresAt ? formatAccraTime(preview.expiresAt) : "when you make a change"}.</p>
          )}
          <dl className="space-y-2 rounded-md border bg-background p-3 text-sm">
            <div><dt className="text-xs text-muted-foreground">Title</dt><dd className="font-medium">{title.trim()}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Message</dt><dd className="whitespace-pre-wrap">{body.trim()}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Deep link</dt><dd>{deepLink.trim() || "None"}</dd></div>
          </dl>
          {audienceMode === "filters" && (
            <p className="text-xs text-muted-foreground">
              Filter snapshot: {Object.entries(normalizedFilters).map(([key, value]) => `${key} = ${value}`).join(" · ")}
            </p>
          )}
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Users matched</dt><dd className="font-medium">{preview.candidateUserCount}</dd></div>
            <div><dt className="text-muted-foreground">Eligible users</dt><dd className="font-medium">{preview.recipientUserCount}</dd></div>
            <div><dt className="text-muted-foreground">Active devices to push</dt><dd className="font-medium">{preview.eligibleDeviceCount}</dd></div>
            <div><dt className="text-muted-foreground">Excluded users / devices</dt><dd className="font-medium">{preview.excludedUserCount} / {preview.excludedDeviceCount}</dd></div>
          </dl>
          {preview.minimumAppVersion && <p className="text-xs text-muted-foreground">Targeted push requires app version {preview.minimumAppVersion} or newer.</p>}
          {preview.recentReminder && (
            <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-warning" role="alert">
              An update reminder already went to {preview.recentReminder.attemptedCount} devices on{" "}
              {formatAccraTime(preview.recentReminder.sentAt)}.{" "}
              {preview.recentReminder.unfinished
                ? "It still has unsent devices. Resume it instead, or people will get two."
                : "Sending again now will repeat it for anyone who has not updated."}{" "}
              <Link className="underline underline-offset-2" href={`/announcements/${preview.recentReminder.campaignId}`}>Open that reminder</Link>
            </p>
          )}
          {preview.warning && <p className="text-sm text-destructive" role="alert">{preview.warning}</p>}
          {preview.audienceType === "selected_group" && preview.campaignId && (
            <div className="space-y-2" role="group" aria-label="Snapshotted audience details">
              <h4 className="text-sm font-medium">Users in this snapshot</h4>
              {previewAudienceLoading ? (
                <p className="text-sm text-muted-foreground" role="status">Loading audience details…</p>
              ) : previewAudience ? (
                <>
                  <ul className="divide-y rounded-md border" aria-live="polite">
                    {previewAudience.items.map((item) => (
                      <li key={item.userId} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                        <span className="min-w-0">
                          <span className="block font-medium">{item.label}</span>
                          <span className="block truncate text-xs text-muted-foreground">{item.contactHint}</span>
                        </span>
                        <span className="text-right text-xs">
                          <span className="block">{item.eligibleForInbox ? "Inbox and push eligible" : "Excluded: no compatible active device"}</span>
                          <span className="block text-muted-foreground">
                            {item.eligibleDeviceCount} eligible · {item.excludedDeviceCount} excluded devices
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                    <span>
                      {previewAudience.total === 0
                        ? "No users in this snapshot"
                        : `Showing ${(previewAudience.page - 1) * previewAudience.perPage + 1}–${Math.min(previewAudience.page * previewAudience.perPage, previewAudience.total)} of ${previewAudience.total}`}
                    </span>
                    <div className="flex gap-2">
                      <Button type="button" variant="outline" size="sm" disabled={previewAudienceLoading || previewAudience.page <= 1} onClick={() => setPreviewAudiencePage((page) => page - 1)}>Previous</Button>
                      <Button type="button" variant="outline" size="sm" disabled={previewAudienceLoading || previewAudience.page * previewAudience.perPage >= previewAudience.total} onClick={() => setPreviewAudiencePage((page) => page + 1)}>Next</Button>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-sm text-destructive" role="alert">Audience details did not load. Create a fresh preview before confirming.</p>
              )}
            </div>
          )}
          {preview.campaignId && (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                onClick={handleConfirm}
                disabled={!preview.canConfirm || previewExpired || started || confirmLoading || previewLoading || previewAudienceLoading || (preview.audienceType === "selected_group" && !previewAudience)}
              >
                {confirmLoading ? "Queueing…" : `Confirm and send to ${preview.eligibleDeviceCount} devices`}
              </Button>
              <Button type="button" variant="outline" disabled={confirmLoading} onClick={clearPreview}>Cancel preview</Button>
            </div>
          )}
        </section>
      )}

      <Button type="submit" disabled={previewLoading || confirmLoading}>
        {previewLoading ? "Preparing preview…" : previewExpired ? "Create fresh preview" : "Preview campaign"}
      </Button>
    </form>
  );
}
