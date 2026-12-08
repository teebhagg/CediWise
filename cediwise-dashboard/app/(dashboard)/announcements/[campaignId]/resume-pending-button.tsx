"use client";

import { Button } from "@/components/ui/button";
import { resumeAnnouncementCampaign } from "@/lib/actions/announcements";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function ResumePendingButton({ campaignId }: { campaignId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleResume() {
    setLoading(true);
    setMessage(null);
    setError(null);
    try {
      const result = await resumeAnnouncementCampaign(campaignId);
      if (result.error) setError(result.error);
      else setMessage(`Campaign ${result.status}. Provider accepted ${result.accepted ?? 0} additional device(s).`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not resume pending devices");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" onClick={handleResume} disabled={loading}>
        {loading ? "Resuming…" : "Resume unsent devices"}
      </Button>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      {message && <p className="text-sm text-emerald-700" role="status" aria-live="polite">{message}</p>}
    </div>
  );
}
