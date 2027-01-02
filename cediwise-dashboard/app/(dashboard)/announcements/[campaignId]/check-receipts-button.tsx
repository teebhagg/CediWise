"use client";

import { Button } from "@/components/ui/button";
import { checkPushReceipts } from "@/lib/actions/announcements";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function CheckReceiptsButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function check() {
    setError(null);
    startTransition(async () => {
      const result = await checkPushReceipts().catch(() => ({ error: "Delivery results could not be checked." }));
      if (result.error) setError(result.error);
      router.refresh();
    });
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" onClick={check} disabled={pending}>
        {pending ? "Checking…" : "Check delivery now"}
      </Button>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
  );
}
