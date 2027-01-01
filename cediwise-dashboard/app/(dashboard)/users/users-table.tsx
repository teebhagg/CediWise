"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmailComposerDialog } from "@/components/emails/email-composer-dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listMatchingUserContacts,
  type UserWithProfile,
  type UsersListCursor,
  type UsersListFilters,
} from "@/lib/actions/users";
import { getEmailContact, getPrimaryContact, isCediwisePhoneUser } from "@/lib/utils/users";
import { SmsComposerDialog } from "@/components/sms/sms-composer-dialog";
import { ArrowLeft01Icon, ArrowRight01Icon, UserSearch01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUserSelection } from "./selection-store";

interface UsersTableProps {
  users: UserWithProfile[];
  total: number;
  hasPrevious: boolean;
  hasNext: boolean;
  previousCursor: UsersListCursor | null;
  nextCursor: UsersListCursor | null;
  page: number;
  cursorRecovered?: boolean;
  perPage: number;
  filters: UsersListFilters;
  /** False while targeted push is switched off on the server. */
  pushEnabled?: boolean;
}

export function UsersTable({
  users,
  total,
  hasPrevious,
  hasNext,
  previousCursor,
  nextCursor,
  page,
  cursorRecovered = false,
  perPage,
  filters,
  pushEnabled = false,
}: UsersTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(filters.search ?? "");
  const { selected, add, remove, clear } = useUserSelection();
  const [selectingAll, setSelectingAll] = useState(false);
  const selectAllRequest = useRef(0);
  const [selectionError, setSelectionError] = useState<string | null>(null);

  const updateParams = useCallback(function updateParams(
    updates: Record<string, string | undefined>,
    options: { resetPage?: boolean } = {}
  ) {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (value === undefined || value === "") {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    });
    if (options.resetPage ?? true) {
      params.set("page", "1");
      params.delete("cursorCreatedAt");
      params.delete("cursorId");
      params.delete("direction");
    }
    router.push(`/users?${params.toString()}`);
  }, [router, searchParams]);

  function onPageChange(direction: "next" | "previous") {
    if (direction === "next" && hasNext && nextCursor) {
      updateParams({
        page: String(page + 1),
        cursorCreatedAt: nextCursor.createdAt,
        cursorId: nextCursor.id,
        direction: "next",
      }, { resetPage: false });
    } else if (direction === "previous" && hasPrevious && previousCursor) {
      updateParams({
        page: String(Math.max(1, page - 1)),
        cursorCreatedAt: previousCursor.createdAt,
        cursorId: previousCursor.id,
        direction: "previous",
      }, { resetPage: false });
    }
  }

  function onPerPageChange(newPerPage: number) {
    updateParams({ perPage: String(newPerPage), page: "1" });
  }

  function applySearch(val: string) {
    const trimmed = val.trim();
    if (trimmed.length === 0) {
      updateParams({ search: undefined, page: "1" });
      return;
    }
    if (trimmed.length < 3) return;
    updateParams({ search: trimmed, page: "1" });
  }

  function resetFilters() {
    setSearch("");
    router.push("/users?page=1");
  }

  useEffect(() => {
    const currentSearch = filters.search ?? "";
    const trimmed = search.trim();
    if (currentSearch === trimmed) return;

    const timer = setTimeout(() => {
      const nextValue = search.trim();
      if (nextValue.length === 0) {
        updateParams({ search: undefined, page: "1" });
        return;
      }
      if (nextValue.length < 3) return;
      updateParams({ search: nextValue, page: "1" });
    }, 1500);

    return () => clearTimeout(timer);
  }, [search, filters.search, updateParams]);

  const selectedContacts = useMemo(() => Object.values(selected), [selected]);

  const selectedRecipients = useMemo(() => selectedContacts.flatMap((contact) => {
    const email = getEmailContact(contact);
    return email ? [{ userId: contact.id, email, name: contact.name ?? undefined }] : [];
  }), [selectedContacts]);

  const selectedSmsRecipients = useMemo(() => selectedContacts.flatMap((contact) =>
    contact.phone ? [{ userId: contact.id, phone: contact.phone, name: contact.name ?? undefined }] : [],
  ), [selectedContacts]);

  const allVisibleSelected = users.length > 0 && users.every((user) => selected[user.id]);
  const hasActiveFilters = useMemo(() => {
    return !!(
      filters.search ||
      filters.profileStatus ||
      filters.tier ||
      filters.subscriptionStatus ||
      filters.inactiveDays ||
      filters.versionStatus
    );
  }, [filters]);

  function toggleRow(user: UserWithProfile, checked: boolean) {
    if (checked) add([user]);
    else remove([user.id]);
  }

  function toggleAllVisible(checked: boolean) {
    if (checked) add(users);
    else remove(users.map((user) => user.id));
  }

  async function selectAllMatching() {
    const request = ++selectAllRequest.current;
    setSelectionError(null);
    setSelectingAll(true);
    try {
      const contacts = await listMatchingUserContacts(filters);
      if (request === selectAllRequest.current) add(contacts);
    } catch (cause) {
      if (request === selectAllRequest.current) {
        setSelectionError(cause instanceof Error ? cause.message : "Could not select everyone matching.");
      }
    } finally {
      if (request === selectAllRequest.current) setSelectingAll(false);
    }
  }

  function clearSelection() {
    // A lookup still running must not bring the selection back.
    selectAllRequest.current += 1;
    setSelectingAll(false);
    clear();
  }

  return (
    <div className="space-y-4">
      {cursorRecovered ? <p role="status" className="text-sm text-muted-foreground">The user list changed while you were paging. Showing the first page again.</p> : null}
      {selectedContacts.length > 0 ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/20 p-3">
          <p className="text-sm text-muted-foreground">
            {selectedContacts.length} selected across all pages · {selectedRecipients.length} can get email ·{" "}
            {selectedSmsRecipients.length} can get SMS
            {pushEnabled ? null : " · push to selected users is turned off"}
          </p>
          <div className="flex items-center gap-2">
            {selectedRecipients.length > 0 ? <EmailComposerDialog
              triggerLabel="Send Email"
              triggerVariant="outline"
              triggerSize="sm"
              recipients={selectedRecipients}
              lockedRecipients={true}
              audienceType="selected_users"
              source="users_tab"
              title="Email selected users"
              description="Send a branded email to selected users."
            /> : null}
            {selectedSmsRecipients.length > 0 ? <SmsComposerDialog
              triggerLabel="Send SMS"
              triggerVariant="default"
              triggerSize="sm"
              recipients={selectedSmsRecipients}
              audienceType="selected_users"
              source="users_tab"
              title="SMS selected users"
              description="Send an SMS to selected users with a phone number."
            /> : null}
            {pushEnabled ? (
              <Button variant="outline" size="sm" onClick={() => router.push("/announcements?audience=selected")}>
                Send Push
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" onClick={clearSelection}>
              Clear
            </Button>
          </div>
        </div>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <HugeiconsIcon
            icon={UserSearch01Icon}
            strokeWidth={2}
            className="text-muted-foreground absolute left-3 top-1/2 size-4 -translate-y-1/2"
          />
          <Input
            placeholder="Search by name, email, phone, or ID..."
            maxLength={160}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                applySearch(search);
              }
            }}
            className="pl-9"
          />
        </div>

        <Select
          items={[
            { label: "All profiles", value: "all" },
            { label: "Setup complete", value: "complete" },
            { label: "Setup incomplete", value: "incomplete" },
            { label: "No profile", value: "missing" },
          ]}
          value={filters.profileStatus ?? "all"}
          onValueChange={(value) =>
            updateParams({
              profileStatus: value === "all" ? undefined : value ?? undefined,
            })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="All profiles" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">All profiles</SelectItem>
              <SelectItem value="complete">Setup complete</SelectItem>
              <SelectItem value="incomplete">Setup incomplete</SelectItem>
              <SelectItem value="missing">No profile</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>

        <Select
          items={[
            { label: "All tiers", value: "all" },
            { label: "Free", value: "free" },
            { label: "Budget", value: "budget" },
            { label: "SME", value: "sme" },
          ]}
          value={filters.tier ?? "all"}
          onValueChange={(value) =>
            updateParams({ tier: value === "all" ? undefined : value ?? undefined })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="All tiers" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">All tiers</SelectItem>
              <SelectItem value="free">Free</SelectItem>
              <SelectItem value="budget">Budget</SelectItem>
              <SelectItem value="sme">SME</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>

        <Select
          items={[
            { label: "All statuses", value: "all" },
            { label: "Active", value: "active" },
            { label: "Trial", value: "trial" },
            { label: "Expired", value: "expired" },
            { label: "Canceled", value: "canceled" },
          ]}
          value={filters.subscriptionStatus ?? "all"}
          onValueChange={(value) =>
            updateParams({
              subscriptionStatus: value === "all" ? undefined : value ?? undefined,
            })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="trial">Trial</SelectItem>
              <SelectItem value="expired">Expired</SelectItem>
              <SelectItem value="canceled">Canceled</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>

        <Select
          items={[
            { label: "Any activity", value: "all" },
            { label: "15+ days inactive", value: "15" },
            { label: "30+ days inactive", value: "30" },
            { label: "45+ days inactive", value: "45" },
            { label: "60+ days inactive", value: "60" },
            { label: "75+ days inactive", value: "75" },
            { label: "90+ days inactive", value: "90" },
          ]}
          value={filters.inactiveDays ? String(filters.inactiveDays) : "all"}
          onValueChange={(value) =>
            updateParams({
              inactiveDays: value === "all" ? undefined : value ?? undefined,
            })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="Any activity" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">Any activity</SelectItem>
              <SelectItem value="15">15+ days inactive</SelectItem>
              <SelectItem value="30">30+ days inactive</SelectItem>
              <SelectItem value="45">45+ days inactive</SelectItem>
              <SelectItem value="60">60+ days inactive</SelectItem>
              <SelectItem value="75">75+ days inactive</SelectItem>
              <SelectItem value="90">90+ days inactive</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>

        <Select
          items={[
            { label: "All versions", value: "all" },
            { label: "Outdated", value: "outdated" },
            { label: "Current", value: "current" },
            { label: "Unknown", value: "unknown" },
          ]}
          value={filters.versionStatus ?? "all"}
          onValueChange={(value) =>
            updateParams({
              versionStatus: value === "all" ? undefined : value ?? undefined,
            })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="All versions" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">All versions</SelectItem>
              <SelectItem value="outdated">Outdated</SelectItem>
              <SelectItem value="current">Current</SelectItem>
              <SelectItem value="unknown">Unknown</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Search runs automatically at 3+ characters. Clear to reset.
        </p>
        {hasActiveFilters ? (
          <div className="flex items-center gap-2">
            {total > 0 ? (
              <Button variant="outline" size="sm" onClick={selectAllMatching} disabled={selectingAll}>
                {selectingAll ? "Selecting…" : `Select all ${total} matching`}
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Reset filters
            </Button>
          </div>
        ) : null}
      </div>
      {selectionError ? <p role="alert" className="text-sm text-destructive">{selectionError}</p> : null}
      <div className="rounded-lg border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="h-10 px-4 text-left font-medium w-12">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={(event) => toggleAllVisible(event.target.checked)}
                    aria-label="Select all visible users"
                  />
                </th>
                <th className="h-10 px-4 text-left font-medium">Name</th>
                <th className="h-10 px-4 text-left font-medium">Email / Phone</th>
                <th className="h-10 px-4 text-left font-medium">Profile</th>
                <th className="h-10 px-4 text-left font-medium">Tier</th>
                <th className="h-10 px-4 text-left font-medium">Status</th>
                <th className="h-10 px-4 text-left font-medium">Trial ends</th>
                <th className="h-10 px-4 text-left font-medium">Created</th>
                <th className="h-10 px-4 w-48" />
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="h-24 px-4 text-center text-muted-foreground"
                  >
                    {filters.search ? "No matches for your search." : "No users found."}
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const { primary, secondary } = getPrimaryContact(u.email, u.phone);
                  const hasEmail = !!u.email && !isCediwisePhoneUser(u.email);
                  const hasPhone = !!u.phone || isCediwisePhoneUser(u.email);
                  const isPhoneAuth = isCediwisePhoneUser(u.email);
                  return (
                    <tr
                      key={u.id}
                      className="border-b last:border-0 hover:bg-muted/30 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={!!selected[u.id]}
                          onChange={(event) => toggleRow(u, event.target.checked)}
                          aria-label={`Select ${u.name || u.email || u.id}`}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium">
                          {u.name || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">{primary}</span>
                          {secondary && (
                            <span className="text-muted-foreground text-xs">
                              {secondary}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {u.profile ? (
                          <Badge
                            variant={
                              u.profile.setupCompleted ? "default" : "secondary"
                            }
                          >
                            {u.profile.setupCompleted ? "Setup done" : "Incomplete"}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">No profile</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {u.subscription ? (
                          <Badge
                            variant={
                              u.subscription.tier === "sme"
                                ? "default"
                                : u.subscription.tier === "budget"
                                  ? "secondary"
                                  : "outline"
                            }
                          >
                            {u.subscription.tier.toUpperCase()}
                          </Badge>
                        ) : (
                          <Badge variant="outline">FREE</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {u.subscription ? (
                          <Badge
                            variant={
                              u.subscription.status === "active"
                                ? "default"
                                : u.subscription.status === "trial"
                                  ? "secondary"
                                  : u.subscription.status === "expired"
                                    ? "destructive"
                                    : "outline"
                            }
                          >
                            {u.subscription.status}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {u.subscription?.trialEndsAt
                          ? new Date(u.subscription.trialEndsAt).toLocaleDateString()
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Link href={`/users/${u.id}`}>
                            <Button variant="ghost" size="sm">
                              View
                              <HugeiconsIcon
                                icon={ArrowRight01Icon}
                                strokeWidth={2}
                                className="ml-1 size-4"
                              />
                            </Button>
                          </Link>
                          <Link href={`/users/${u.id}`}>
                            <Button variant="ghost" size="sm">
                              View
                              <HugeiconsIcon
                                icon={ArrowRight01Icon}
                                strokeWidth={2}
                                className="ml-1 size-4"
                              />
                            </Button>
                          </Link>
                          {isPhoneAuth && hasPhone ? (
                            <SmsComposerDialog
                              triggerLabel="SMS"
                              recipients={[
                                {
                                  userId: u.id,
                                  phone: u.phone ?? primary,
                                  name: u.name ?? undefined,
                                },
                              ]}
                              audienceType="single"
                              source="users_tab"
                              title="SMS user"
                              description="Send an SMS to this user."
                            />
                          ) : hasEmail ? (
                            <EmailComposerDialog
                              triggerLabel="Email"
                              recipients={[
                                {
                                  userId: u.id,
                                  email: u.email ?? "",
                                  name: u.name ?? undefined,
                                },
                              ]}
                              lockedRecipients={true}
                              audienceType="single"
                              source="users_tab"
                              title="Email user"
                              description="Send a branded email to this user."
                            />
                          ) : (
                            <Button variant="ghost" size="sm" disabled>
                              No contact
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-4 border-t px-4 py-3">
          <div className="flex items-center gap-4">
            <p className="whitespace-nowrap text-sm text-muted-foreground">
              Showing {users.length} of {total} users
            </p>
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap text-sm text-muted-foreground">Lines:</span>
              <Select value={String(perPage)} onValueChange={(value) => onPerPageChange(Number(value))}>
                <SelectTrigger size="sm" className="w-[70px]"><SelectValue /></SelectTrigger>
                <SelectContent align="start">
                  <SelectGroup>
                    {[10, 20, 50, 100].map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={!hasPrevious || !previousCursor} onClick={() => onPageChange("previous")}>
              <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-4" /> Previous
            </Button>
            <Button variant="outline" size="sm" disabled={!hasNext || !nextCursor} onClick={() => onPageChange("next")}>
              Next <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
