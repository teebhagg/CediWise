"use client";

import { Button } from "@/components/ui/button";
import { setInboundEmailsRead } from "@/lib/actions/inbox";
import { useState, useTransition } from "react";

export function ReadToggle({ id, unread }: { id: string; unread: boolean }) {
  const [isPending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div className="shrink-0 text-right">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={isPending}
        onClick={() => startTransition(async () => {
          setFailed(false);
          try {
            await setInboundEmailsRead([id], unread);
          } catch {
            setFailed(true);
          }
        })}
      >
        {unread ? "Mark read" : "Mark unread"}
      </Button>
      {failed ? <p role="alert" className="text-xs text-destructive">Could not update. Try again.</p> : null}
    </div>
  );
}

/** Only the messages on screen, so one that arrives meanwhile stays unread. */
export function MarkAllRead({ ids }: { ids: string[] }) {
  const [isPending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div className="text-right">
      <Button
        type="button"
        variant="outline"
        disabled={isPending}
        onClick={() => startTransition(async () => {
          setFailed(false);
          try {
            await setInboundEmailsRead(ids, true);
          } catch {
            setFailed(true);
          }
        })}
      >
        {isPending ? "Marking…" : "Mark this page as read"}
      </Button>
      {failed ? <p role="alert" className="mt-1 text-xs text-destructive">Could not update. Try again.</p> : null}
    </div>
  );
}
