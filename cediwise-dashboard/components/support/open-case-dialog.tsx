"use client";

import type { QuickActionTarget } from "@/components/quick-actions/store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { addSupportCaseNote, createSupportCase, takeSupportCase } from "@/lib/actions/support-cases";
import { requestKeyFor } from "@/lib/request-key";
import {
  SUPPORT_CASE_NOTE_MAX_LENGTH,
  SUPPORT_CASE_PRIORITIES,
  SUPPORT_CASE_PRIORITY_LABELS,
  SUPPORT_CASE_REASON_CODES,
  SUPPORT_CASE_REASON_LABELS,
} from "@/lib/support-cases/constants";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

const selectClass = "h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function describe({ customer, feedbackId, websiteReportId }: QuickActionTarget) {
  if (customer) return `${customer.name ?? "No name"} · ${customer.contact}`;
  if (feedbackId) return "About this app feedback";
  if (websiteReportId) return "About this website report";
  return "For this customer";
}

export function OpenCaseDialog({ target, onClose }: { target: QuickActionTarget; onClose: () => void }) {
  const router = useRouter();
  const [priority, setPriority] = useState("normal");
  const [reasonCode, setReasonCode] = useState("support_request");
  const [note, setNote] = useState("");
  const [mine, setMine] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unfinished, setUnfinished] = useState<{ caseId: string; message: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const input = {
        userId: target.customer?.id ?? target.userId ?? null,
        feedbackId: target.feedbackId ?? null,
        websiteReportId: target.websiteReportId ?? null,
        priority,
        reasonCode,
      };
      const create = await requestKeyFor("support-case", input);
      const { caseId } = await createSupportCase({ creationKey: create.key, ...input });
      create.clear();

      // The case exists from here on, so a problem below must not offer to open it again.
      const problems: string[] = [];
      if (mine) {
        await takeSupportCase({ caseId, requestKey: crypto.randomUUID() }).catch(() => problems.push("it isn't assigned to you"));
      }
      const body = note.trim();
      if (body) {
        await addSupportCaseNote({ noteId: crypto.randomUUID(), caseId, body }).catch(() => problems.push("your note wasn't saved"));
      }
      router.refresh();
      if (problems.length > 0) {
        setUnfinished({ caseId, message: `The case is open, but ${problems.join(" and ")}.` });
        return;
      }
      onClose();
      router.push(`/support-cases/${caseId}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open the support case.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Open a support case</DialogTitle>
          <DialogDescription>{describe(target)}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm font-medium">
              <span>What is it about?</span>
              <select className={selectClass} value={reasonCode} onChange={(event) => setReasonCode(event.target.value)}>
                {SUPPORT_CASE_REASON_CODES.map((value) => <option key={value} value={value}>{SUPPORT_CASE_REASON_LABELS[value]}</option>)}
              </select>
            </label>
            <label className="space-y-1.5 text-sm font-medium">
              <span>Priority</span>
              <select className={selectClass} value={priority} onChange={(event) => setPriority(event.target.value)}>
                {SUPPORT_CASE_PRIORITIES.map((value) => <option key={value} value={value}>{SUPPORT_CASE_PRIORITY_LABELS[value]}</option>)}
              </select>
            </label>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="new-case-note" className="text-sm font-medium">Note for the team (optional)</label>
            <Textarea
              id="new-case-note"
              rows={4}
              value={note}
              maxLength={SUPPORT_CASE_NOTE_MAX_LENGTH}
              onChange={(event) => setNote(event.target.value)}
              placeholder="What happened? Leave out passwords, PINs and account numbers."
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4" checked={mine} onChange={(event) => setMine(event.target.checked)} />
            Assign it to me
          </label>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          {unfinished ? <p role="alert" className="text-sm text-warning">{unfinished.message}</p> : null}
          <DialogFooter>
            {unfinished ? (
              <Button render={<Link href={`/support-cases/${unfinished.caseId}`} onClick={onClose} />} nativeButton={false}>Go to the case</Button>
            ) : (
              <>
                <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
                <Button type="submit" disabled={saving}>{saving ? "Opening…" : "Open case"}</Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
