"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { takeSupportCase, updateSupportCase, type SupportCaseRecord } from "@/lib/actions/support-cases";
import { requestKeyFor } from "@/lib/request-key";
import {
  SUPPORT_CASE_PRIORITIES,
  SUPPORT_CASE_PRIORITY_LABELS,
  SUPPORT_CASE_STATUSES,
  SUPPORT_CASE_STATUS_LABELS,
} from "@/lib/support-cases/constants";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  supportCase: Pick<SupportCaseRecord, "id" | "status" | "priority" | "assignee_user_id" | "reason_code" | "updated_at">;
  /** Who the buttons are for, so several rows stay distinguishable to a screen reader. */
  label: string;
  size?: "sm" | "default";
};

/** One-click changes to a case. Each is recorded in its history under the reason it was opened. */
export function CaseQuickActions({ supportCase, label, size = "sm" }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const finished = supportCase.status === "resolved" || supportCase.status === "closed";

  async function run(name: string, action: (requestKey: string) => Promise<unknown>) {
    setError(null);
    setBusy(name);
    try {
      const request = await requestKeyFor("support-quick", { id: supportCase.id, at: supportCase.updated_at, name });
      await action(request.key);
      request.clear();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the case.");
    } finally {
      setBusy(null);
    }
  }
  const change = (changes: { status?: string; priority?: string; assigneeUserId?: null }) =>
    run(JSON.stringify(changes), (requestKey) =>
      updateSupportCase({ caseId: supportCase.id, requestKey, changes, reasonCode: supportCase.reason_code }));

  return (
    <div className="shrink-0">
      <div className="flex items-center justify-end gap-1.5">
        {finished ? (
          <Button size={size} variant="outline" disabled={!!busy} onClick={() => change({ status: "open" })} aria-label={`Reopen: ${label}`}>Reopen</Button>
        ) : supportCase.assignee_user_id ? (
          <Button size={size} variant="outline" disabled={!!busy} onClick={() => change({ status: "resolved" })} aria-label={`Resolve: ${label}`}>
            {busy ? "Saving…" : "Resolve"}
          </Button>
        ) : (
          <Button size={size} className="bg-primary/12 text-primary hover:bg-primary/20" disabled={!!busy} onClick={() => run("take", (requestKey) => takeSupportCase({ caseId: supportCase.id, requestKey }))} aria-label={`Take case: ${label}`}>
            {busy ? "Saving…" : "Take case"}
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size={size === "sm" ? "icon-sm" : "icon"} variant="ghost" disabled={!!busy} aria-label={`More changes: ${label}`} />}>
            <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Change status</DropdownMenuLabel>
              {SUPPORT_CASE_STATUSES.filter((value) => value !== supportCase.status).map((value) => (
                <DropdownMenuItem key={value} onClick={() => change({ status: value })}>{SUPPORT_CASE_STATUS_LABELS[value]}</DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Change priority</DropdownMenuLabel>
              {SUPPORT_CASE_PRIORITIES.filter((value) => value !== supportCase.priority).map((value) => (
                <DropdownMenuItem key={value} onClick={() => change({ priority: value })}>{SUPPORT_CASE_PRIORITY_LABELS[value]}</DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            {supportCase.assignee_user_id ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => change({ assigneeUserId: null })}>Hand back to the team</DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {error ? <p role="alert" className="mt-1 max-w-60 text-right text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
