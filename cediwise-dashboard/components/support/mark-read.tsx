"use client";

import { setInboundEmailsRead } from "@/lib/actions/inbox";
import { useEffect } from "react";

/** Runs in the browser, so link prefetching never marks a message as read. */
export function MarkRead({ ids }: { ids: string[] }) {
  const key = ids.join(",");
  useEffect(() => {
    if (key) setInboundEmailsRead(key.split(",")).catch((error) => console.error("Could not mark messages as read", error));
  }, [key]);
  return null;
}
