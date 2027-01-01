"use client";

import { Button } from "@/components/ui/button";
import { resumeEmailCampaign, type EmailCampaignRow } from "@/lib/actions/emails";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function CampaignActions({
  campaignId,
  status,
  queued,
  failed,
}: {
  campaignId: string;
  status: EmailCampaignRow["status"];
  queued: number;
  failed: number;
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const unfinished = queued > 0 || status === "queued" || status === "sending";
  const canRetry = failed > 0 && (status === "failed" || status === "partial_failed");

  async function run(retryFailed: boolean) {
    setMessage(null);
    setRunning(true);
    try {
      let result = await resumeEmailCampaign(campaignId, retryFailed);
      let failures = result.failed;
      const attempted = result.attempted;
      while (result.remaining > 0) {
        const previous = result.remaining;
        result = await resumeEmailCampaign(campaignId);
        failures += result.failed;
        if (result.remaining >= previous) break;
      }
      if (retryFailed && attempted === 0) {
        setMessage("Nothing was retried. These sends have no recorded result and may already have arrived.");
      } else if (result.remaining > 0) {
        setMessage(`${result.remaining} still waiting. Try again.`);
      } else {
        setMessage(failures > 0 ? `${failures} failed. See the reasons below.` : "Finished sending.");
      }
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not continue this email.");
    } finally {
      setRunning(false);
      router.refresh();
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {message ? <p role="status" className="text-sm text-muted-foreground">{message}</p> : null}
      {unfinished ? (
        <Button onClick={() => run(false)} disabled={running}>{running ? "Sending…" : "Continue sending"}</Button>
      ) : null}
      {canRetry ? (
        <Button onClick={() => run(true)} disabled={running}>{running ? "Retrying…" : `Retry failed (${failed})`}</Button>
      ) : null}
    </div>
  );
}
