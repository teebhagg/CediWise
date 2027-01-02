"use client";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { addSupportCaseNote } from "@/lib/actions/support-cases";
import { SUPPORT_CASE_NOTE_MAX_LENGTH } from "@/lib/support-cases/constants";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";

export function NoteForm({ caseId }: { caseId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Kept for the same text, so retrying a lost request cannot add the note twice.
  const pending = useRef<{ id: string; body: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if (!text) return;
    if (pending.current?.body !== text) pending.current = { id: crypto.randomUUID(), body: text };
    setError(null);
    setSaving(true);
    try {
      await addSupportCaseNote({ noteId: pending.current.id, caseId, body: text });
      pending.current = null;
      // Keep anything typed while this note was saving.
      setBody((current) => current === body ? "" : current);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the note.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="case-note" className="text-sm font-medium">Add a note</label>
      <Textarea
        id="case-note"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        maxLength={SUPPORT_CASE_NOTE_MAX_LENGTH}
        rows={3}
        placeholder="Leave out passwords, PINs and account numbers."
      />
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" size="sm" disabled={saving || !body.trim()}>{saving ? "Saving…" : "Add note"}</Button>
    </form>
  );
}
