"use client";

import { EmailComposerDialog } from "@/components/emails/email-composer-dialog";
import { SmsComposerDialog } from "@/components/sms/sms-composer-dialog";
import { Button } from "@/components/ui/button";
import { listMatchingUserContacts, type UserContact, type UsersListFilters } from "@/lib/actions/users";
import { OUTREACH, type OutreachKey } from "@/lib/outreach/messages";
import { emailRecipients, smsRecipients } from "@/lib/utils/users";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useUserSelection } from "./selection-store";

type Channel = "email" | "sms" | "push";

/** Contacts everyone in the group being viewed, starting from the message written for it. */
export function GroupOutreach({ group, filters, total, pushEnabled }: {
  group: OutreachKey;
  filters: UsersListFilters;
  total: number;
  pushEnabled: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState<Channel | null>(null);
  const [open, setOpen] = useState<{ channel: "email" | "sms"; contacts: UserContact[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { label } = OUTREACH[group];
  // Reminders to update go to devices, whatever version the targeted push needs.
  const canPush = pushEnabled || group === "old_version";

  async function start(channel: Channel) {
    setError(null);
    if (channel === "push" && group === "old_version") {
      router.push("/announcements?audience=outdated");
      return;
    }
    setLoading(channel);
    try {
      const contacts = await listMatchingUserContacts(filters);
      if (channel === "push") {
        const { clear, add } = useUserSelection.getState();
        clear();
        add(contacts);
        router.push(`/announcements?audience=selected&message=${group}`);
        return;
      }
      const reachable = channel === "email" ? emailRecipients(contacts) : smsRecipients(contacts);
      if (reachable.length === 0) {
        setError(channel === "email" ? "Nobody in this group has an email address." : "Nobody in this group has a phone number.");
        return;
      }
      setOpen({ channel, contacts });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this group.");
    } finally {
      setLoading(null);
    }
  }

  const close = (next: boolean) => { if (!next) setOpen(null); };
  const reach = (count: number, contact: string) =>
    `${count} of ${open?.contacts.length} ${open?.contacts.length === 1 ? "person has" : "people have"} ${contact}. Edit the message before you send it.`;

  return (
    <section aria-label={`Message this group: ${label}`} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/50 p-4">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold">Message all {total.toLocaleString("en-GB")} in this group</h2>
        <p className="text-sm text-muted-foreground">A message is already written for them. You can edit it before sending.</p>
        {error ? <p role="alert" className="mt-1 text-sm text-destructive">{error}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!!loading} onClick={() => start("email")}>{loading === "email" ? "Loading…" : "Email"}</Button>
        <Button size="sm" variant="outline" disabled={!!loading} onClick={() => start("sms")}>{loading === "sms" ? "Loading…" : "SMS"}</Button>
        {canPush ? (
          <Button size="sm" variant="outline" disabled={!!loading} onClick={() => start("push")}>{loading === "push" ? "Loading…" : "Push"}</Button>
        ) : null}
      </div>
      {open?.channel === "email" ? (
        <EmailComposerDialog
          open
          onOpenChange={close}
          recipients={emailRecipients(open.contacts)}
          lockedRecipients
          audienceType="selected_users"
          source="users_tab"
          initialTemplate={group}
          title={`Email: ${label}`}
          description={reach(emailRecipients(open.contacts).length, "an email address")}
        />
      ) : null}
      {open?.channel === "sms" ? (
        <SmsComposerDialog
          open
          onOpenChange={close}
          recipients={smsRecipients(open.contacts)}
          audienceType="selected_users"
          source="users_tab"
          initialTemplate={group}
          title={`SMS: ${label}`}
          description={reach(smsRecipients(open.contacts).length, "a phone number")}
        />
      ) : null}
    </section>
  );
}
