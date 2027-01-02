"use client";

import { Button } from "@/components/ui/button";
import { resumeEmailCampaign, stopEmailCampaign, type EmailCampaignRow } from "@/lib/actions/emails";
import { formatResumeTime } from "@/lib/emails/labels";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function CampaignActions({
  campaignId,
  status,
  pending,
  retryable,
  paused,
}: {
  campaignId: string;
  status: EmailCampaignRow["status"];
  pending: number;
  retryable: number;
  paused: boolean;
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmingStop, setConfirmingStop] = useState(false);
  const unfinished = pending > 0 || status === "queued" || status === "sending";
  const canRetry = retryable > 0 && (paused || status === "failed" || status === "partial_failed");

  async function stop() {
    setMessage(null);
    setRunning(true);
    try {
      const { stopped } = await stopEmailCampaign(campaignId);
      setMessage(`Stopped. ${stopped} ${stopped === 1 ? "person" : "people"} will not get this email.`);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not stop this email.");
    } finally {
      setRunning(false);
      setConfirmingStop(false);
      router.refresh();
    }
  }

  async function run(retryFailed: boolean) {
    setMessage(null);
    setRunning(true);
    try {
      let result = await resumeEmailCampaign(campaignId, retryFailed);
      const attempted = result.attempted;
      while (result.remaining > 0 && !result.pausedUntil) {
        const previous = result.remaining;
        result = await resumeEmailCampaign(campaignId);
        if (result.remaining >= previous) break;
      }
      if (retryFailed && attempted === 0) {
        setMessage("Nothing was retried. These sends have no recorded result and may already have arrived.");
      } else if (result.pausedUntil) {
        setMessage(`The daily limit is reached. ${result.remaining} pending, continuing by themselves on ${formatResumeTime(result.pausedUntil)}.`);
      } else if (result.remaining > 0) {
        setMessage(`${result.remaining} still pending. Try again.`);
      } else {
        setMessage(result.undelivered > 0 ? `${result.undelivered} not delivered. See the reasons below.` : "Finished sending.");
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
        <Button onClick={() => run(false)} disabled={running}>{running ? "Working…" : paused ? "Try now" : "Continue sending"}</Button>
      ) : null}
      {canRetry ? (
        <Button onClick={() => run(true)} disabled={running}>{running ? "Working…" : `Retry failed (${retryable})`}</Button>
      ) : null}
      {pending > 0 ? (
        <Button variant="outline" onClick={() => (confirmingStop ? stop() : setConfirmingStop(true))} disabled={running}>
          {confirmingStop ? `Yes, don't email the other ${pending}` : "Stop sending"}
        </Button>
      ) : null}
    </div>
  );
}
