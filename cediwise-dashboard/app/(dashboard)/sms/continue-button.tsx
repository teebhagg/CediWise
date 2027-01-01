"use client";

import { Button } from "@/components/ui/button";
import { resumeSmsCampaign } from "@/lib/actions/sms";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function ContinueSmsButton({ campaignId }: { campaignId: string }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setError(null);
    setRunning(true);
    try {
      let previous = Number.POSITIVE_INFINITY;
      for (;;) {
        const { remaining } = await resumeSmsCampaign(campaignId);
        if (remaining === 0 || remaining >= previous) break;
        previous = remaining;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not continue.");
    } finally {
      setRunning(false);
      router.refresh();
    }
  }

  return (
    <div className="mt-1">
      <Button size="sm" variant="outline" onClick={run} disabled={running}>{running ? "Sending…" : "Continue sending"}</Button>
      {error ? <p role="alert" className="mt-1 text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
