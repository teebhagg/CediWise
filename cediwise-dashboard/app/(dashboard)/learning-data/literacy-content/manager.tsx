"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { publishLiteracyGlossaryTerm, publishLiteracyQuiz, unpublishLiteracyContent } from "@/lib/actions/literacy-content";

type QuizRow = { lesson_id: string; version: string; questions: unknown[]; source_label: string; source_url: string | null; published_at: string };
type GlossaryRow = { id: string; version: string; term: string; full_form: string | null; definition: string; tags: string[]; module_tags: string[]; source: { label?: string; url?: string } | null; published_at: string };

export function LiteracyContentManager({ quizzes, glossary }: { quizzes: QuizRow[]; glossary: GlossaryRow[] }) {
  const [quiz, setQuiz] = useState({ lessonId: "", version: "1.0.0", sourceLabel: "", sourceUrl: "", questions: "[]" });
  const [term, setTerm] = useState({ id: "", version: "1.0.0", term: "", fullForm: "", definition: "", tags: "", moduleTags: "", sourceLabel: "", sourceUrl: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitQuiz(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(null);
    try {
      const questions = JSON.parse(quiz.questions) as unknown;
      const result = await publishLiteracyQuiz({ ...quiz, questions });
      if (result.error) setError(result.error);
      else window.location.reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Invalid quiz JSON."); }
    finally { setBusy(false); }
  }

  async function submitTerm(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(null);
    const result = await publishLiteracyGlossaryTerm({
      ...term,
      tags: term.tags.split(",").map((value) => value.trim()).filter(Boolean),
      moduleTags: term.moduleTags.split(",").map((value) => value.trim()).filter(Boolean),
    });
    if (result.error) setError(result.error); else window.location.reload();
    setBusy(false);
  }

  async function unpublish(kind: "quiz" | "glossary", id: string) {
    if (!window.confirm(`Unpublish this ${kind}?`)) return;
    setBusy(true); setError(null);
    const result = await unpublishLiteracyContent({ kind, id });
    if (result.error) setError(result.error); else window.location.reload();
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Quizzes & glossary</h1>
        <p className="text-sm text-muted-foreground">Existing learning admins publish directly. Each published revision needs a higher version and an editorial/source reference. Mobile keeps bundled content as the offline fallback.</p>
      </div>
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      <div className="grid gap-6 xl:grid-cols-2">
        <form onSubmit={submitQuiz} className="space-y-3 rounded-xl border p-4">
          <h2 className="text-lg font-semibold">Publish quiz set</h2>
          <Input required placeholder="Existing lesson id" value={quiz.lessonId} onChange={(e) => setQuiz({ ...quiz, lessonId: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input required placeholder="Version, e.g. 1.0.1" value={quiz.version} onChange={(e) => setQuiz({ ...quiz, version: e.target.value })} />
            <Input required placeholder="Source/editorial reference" value={quiz.sourceLabel} onChange={(e) => setQuiz({ ...quiz, sourceLabel: e.target.value })} />
          </div>
          <Input type="url" placeholder="Optional HTTPS source URL" value={quiz.sourceUrl} onChange={(e) => setQuiz({ ...quiz, sourceUrl: e.target.value })} />
          <textarea required aria-label="Quiz questions JSON" className="min-h-64 w-full rounded-md border bg-background p-3 font-mono text-xs" value={quiz.questions} onChange={(e) => setQuiz({ ...quiz, questions: e.target.value })} />
          <p className="text-xs text-muted-foreground">Use an array of questions with stable id, question, options, correctIndex, explanation, and optional did_you_know/source fields.</p>
          <Button type="submit" disabled={busy}>Publish quiz set</Button>
        </form>

        <form onSubmit={submitTerm} className="space-y-3 rounded-xl border p-4">
          <h2 className="text-lg font-semibold">Publish glossary term</h2>
          <div className="grid grid-cols-2 gap-3">
            <Input required placeholder="Stable id, e.g. gls_budget" value={term.id} onChange={(e) => setTerm({ ...term, id: e.target.value })} />
            <Input required placeholder="Version, e.g. 1.0.0" value={term.version} onChange={(e) => setTerm({ ...term, version: e.target.value })} />
          </div>
          <Input required placeholder="Term" value={term.term} onChange={(e) => setTerm({ ...term, term: e.target.value })} />
          <Input placeholder="Full form (optional)" value={term.fullForm} onChange={(e) => setTerm({ ...term, fullForm: e.target.value })} />
          <textarea required aria-label="Glossary definition" className="min-h-28 w-full rounded-md border bg-background p-3 text-sm" placeholder="Plain-language definition" value={term.definition} onChange={(e) => setTerm({ ...term, definition: e.target.value })} />
          <Input required placeholder="Search tags, comma separated" value={term.tags} onChange={(e) => setTerm({ ...term, tags: e.target.value })} />
          <Input placeholder="Module ids, comma separated (MOD-01)" value={term.moduleTags} onChange={(e) => setTerm({ ...term, moduleTags: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input required placeholder="Source/editorial reference" value={term.sourceLabel} onChange={(e) => setTerm({ ...term, sourceLabel: e.target.value })} />
            <Input type="url" placeholder="Optional HTTPS source URL" value={term.sourceUrl} onChange={(e) => setTerm({ ...term, sourceUrl: e.target.value })} />
          </div>
          <Button type="submit" disabled={busy}>Publish glossary term</Button>
        </form>
      </div>

      <section className="space-y-3 rounded-xl border p-4">
        <h2 className="text-lg font-semibold">Published quiz sets ({quizzes.length})</h2>
        {quizzes.length === 0 ? <p className="text-sm text-muted-foreground">No remote quiz sets published. Mobile uses bundled quizzes.</p> : quizzes.map((row) => <div key={`${row.lesson_id}:${row.version}`} className="flex flex-wrap items-center justify-between gap-3 border-t py-3"><div><p className="font-medium">{row.lesson_id} · v{row.version}</p><p className="text-xs text-muted-foreground">{row.questions.length} questions · {row.source_label}</p></div><div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setQuiz({ lessonId: row.lesson_id, version: row.version, sourceLabel: row.source_label, sourceUrl: row.source_url ?? "", questions: JSON.stringify(row.questions, null, 2) })}>Load to edit</Button><Button variant="destructive" size="sm" disabled={busy} onClick={() => void unpublish("quiz", row.lesson_id)}>Unpublish</Button></div></div>)}
      </section>

      <section className="space-y-3 rounded-xl border p-4">
        <h2 className="text-lg font-semibold">Published glossary terms ({glossary.length})</h2>
        {glossary.length === 0 ? <p className="text-sm text-muted-foreground">No remote glossary terms published. Mobile uses the bundled glossary.</p> : glossary.map((row) => <div key={`${row.id}:${row.version}`} className="flex flex-wrap items-center justify-between gap-3 border-t py-3"><div><p className="font-medium">{row.term} · v{row.version}</p><p className="text-xs text-muted-foreground">{row.id} · {row.tags.join(", ")}</p></div><div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setTerm({ id: row.id, version: row.version, term: row.term, fullForm: row.full_form ?? "", definition: row.definition, tags: row.tags.join(", "), moduleTags: row.module_tags.join(", "), sourceLabel: row.source?.label ?? "", sourceUrl: row.source?.url ?? "" })}>Load to edit</Button><Button variant="destructive" size="sm" disabled={busy} onClick={() => void unpublish("glossary", row.id)}>Unpublish</Button></div></div>)}
      </section>
    </div>
  );
}
