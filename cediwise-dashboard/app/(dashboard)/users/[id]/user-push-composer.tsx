"use client";

import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { sendAnnouncementToUser } from "@/lib/actions/announcements";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type UserPushComposerProps = {
  userId: string;
  hasActiveDevice: boolean;
};

export function UserPushComposer({ userId, hasActiveDevice }: UserPushComposerProps) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [deepLink, setDeepLink] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [reportCampaignId, setReportCampaignId] = useState<string | null>(null);

  async function requestFingerprint() {
    const canonicalRequest = JSON.stringify([userId, title.trim(), body.trim(), deepLink.trim() || null]);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalRequest));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function requestStorageKey(fingerprint: string) {
    return `cediwise:admin-push:${userId}:${fingerprint}`;
  }

  async function getOrCreateIdempotencyKey(fingerprint: string) {
    const storageKey = requestStorageKey(fingerprint);
    const existingKey = window.sessionStorage.getItem(storageKey);
    if (existingKey) return existingKey;
    const idempotencyKey = crypto.randomUUID();
    window.sessionStorage.setItem(storageKey, idempotencyKey);
    return idempotencyKey;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setReportCampaignId(null);
    setLoading(true);

    let fingerprint: string;
    let idempotencyKey: string;
    try {
      fingerprint = await requestFingerprint();
      idempotencyKey = await getOrCreateIdempotencyKey(fingerprint);
    } catch {
      setError("Could not prepare a retry-safe send. Allow browser session storage and try again.");
      setLoading(false);
      return;
    }

    let result;
    try {
      result = await sendAnnouncementToUser({
        targetUserId: userId,
        title,
        body,
        deepLink: deepLink || null,
        idempotencyKey,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The send outcome is unknown. Retry this same message.");
      setLoading(false);
      return;
    }

    setLoading(false);

    if (result.error) {
      if (result.previewInvalidated || result.error.includes("This campaign was deleted.")) {
        try {
          window.sessionStorage.removeItem(requestStorageKey(fingerprint));
        } catch {
          // The server tombstone still prevents replaying the deleted request key.
        }
        setError(`${result.error} Click Send push again to create a fresh campaign.`);
      } else {
        setError(result.error);
        setReportCampaignId(result.campaignId || null);
      }
      router.refresh();
      return;
    }

    if (["queued", "sending", "partial", "unknown"].includes(result.status)) {
      setSuccess(`Campaign ${result.status}. Provider accepted ${result.accepted ?? 0} device(s) so far.`);
      setReportCampaignId(result.campaignId || null);
    } else {
      setSuccess(`Campaign ${result.status}. Provider accepted ${result.accepted ?? 0} device(s) in total.`);
      setTitle("");
      setBody("");
      setDeepLink("");
      try {
        window.sessionStorage.removeItem(requestStorageKey(fingerprint));
      } catch {
        // A completed campaign remains safe to retry because the server key is durable.
      }
    }
    router.refresh();
  }

  if (!hasActiveDevice) {
    return (
      <p className="text-sm text-muted-foreground">
        This user has no active push devices registered. They need to open the app and allow
        notifications.
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {success && <p className="text-sm text-emerald-600">{success}</p>}
      {reportCampaignId && (
        <Link className="text-sm text-primary underline-offset-2 hover:underline" href={`/announcements/${reportCampaignId}`}>
          Open campaign report
        </Link>
      )}
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="push-title">Title</FieldLabel>
          <Input
            id="push-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Heads up"
            required
            maxLength={120}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="push-body">Body</FieldLabel>
          <textarea
            id="push-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
            maxLength={500}
            className="min-h-20 w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="push-deeplink">Deep link (optional)</FieldLabel>
          <Input
            id="push-deeplink"
            value={deepLink}
            onChange={(e) => setDeepLink(e.target.value)}
            placeholder="/expenses"
          />
        </Field>
      </FieldGroup>
      <Button type="submit" disabled={loading}>
        {loading ? "Sending…" : "Send push"}
      </Button>
    </form>
  );
}
