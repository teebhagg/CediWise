"use client";

import { setInboundEmailsRead } from "@/lib/actions/inbox";
import { useEffect } from "react";

/** Runs in the browser, so link prefetching never marks a message as read. */
export function MarkRead({ ids }: { ids: string[] }) {
  const key = ids.join(",");
  useEffect(() => {
    async function markRead() {
      const unread = key ? key.split(",") : [];
      for (let index = 0; index < unread.length; index += 100) await setInboundEmailsRead(unread.slice(index, index + 100));
    }
    markRead().catch((error) => console.error("Could not mark messages as read", error));
  }, [key]);
  return null;
}
