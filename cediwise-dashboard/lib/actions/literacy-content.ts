"use server";

import { isAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(user.id, user.email ?? undefined))) throw new Error("Unauthorized");
  return user;
}

function versionParts(value: string): number[] | null {
  if (!/^(0|[1-9]\d*)(?:\.(0|[1-9]\d*)){0,2}$/.test(value)) return null;
  return [...value.split(".").map(Number), 0, 0].slice(0, 3);
}

function requireNewerVersion(next: string, current: string | null | undefined): string | null {
  const nextParts = versionParts(next);
  if (!nextParts) return "Use a numeric content version such as 1.2.0.";
  if (!current) return null;
  const currentParts = versionParts(current);
  if (!currentParts) return "The currently published content version is invalid; correct it before republishing.";
  if (currentParts && nextParts.every((part, index) => part === currentParts[index])) {
    return "Increase the content version whenever published content changes.";
  }
  if (currentParts && nextParts.every((part, index) => part <= currentParts[index]) &&
      !nextParts.some((part, index) => part < currentParts[index])) {
    return "Content version must be newer than the currently published version.";
  }
  for (let index = 0; index < 3; index += 1) {
    if (nextParts[index] < currentParts[index]) return "Content version must be newer than the currently published version.";
    if (nextParts[index] > currentParts[index]) break;
  }
  return null;
}

function validateQuestions(questions: unknown): string | null {
  if (!Array.isArray(questions) || questions.length < 1 || questions.length > 100) {
    return "A quiz must contain between 1 and 100 questions.";
  }
  const ids = new Set<string>();
  for (const item of questions) {
    if (!item || typeof item !== "object") return "Every quiz question must be an object.";
    const q = item as Record<string, unknown>;
    if (typeof q.id !== "string" || !q.id.trim() || ids.has(q.id)) return "Every question needs a unique stable id.";
    ids.add(q.id);
    if (typeof q.question !== "string" || !q.question.trim()) return `Question ${q.id} needs question text.`;
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.some((option) => typeof option !== "string" || !option.trim())) return `Question ${q.id} needs at least two answer options.`;
    if (!Number.isInteger(q.correctIndex) || (q.correctIndex as number) < 0 || (q.correctIndex as number) >= q.options.length) return `Question ${q.id} has an invalid correctIndex.`;
    if (typeof q.explanation !== "string" || !q.explanation.trim()) return `Question ${q.id} needs an explanation.`;
    if (q.did_you_know !== undefined && typeof q.did_you_know !== "string") return `Question ${q.id} has an invalid did_you_know value.`;
  }
  return null;
}

function validSourceUrl(url: string | null | undefined) {
  if (!url) return true;
  try { return new URL(url).protocol === "https:"; } catch { return false; }
}

export async function listPublishedLiteracyContent() {
  await requireAdmin();
  const admin = createAdminClient();
  const [quizzes, glossary] = await Promise.all([
    admin.from("literacy_quizzes").select("lesson_id, locale, version, questions, source_label, source_url, published_at, updated_at").eq("is_published", true).order("lesson_id"),
    admin.from("literacy_glossary").select("id, locale, version, term, full_form, definition, tags, module_tags, source, published_at, updated_at").eq("is_published", true).order("term"),
  ]);
  if (quizzes.error) throw new Error(quizzes.error.message);
  if (glossary.error) throw new Error(glossary.error.message);
  return { quizzes: quizzes.data ?? [], glossary: glossary.data ?? [] };
}

export async function publishLiteracyQuiz(input: {
  lessonId: string;
  version: string;
  sourceLabel: string;
  sourceUrl?: string;
  questions: unknown;
}) {
  const user = await requireAdmin();
  const lessonId = input.lessonId.trim();
  const version = input.version.trim();
  const sourceLabel = input.sourceLabel.trim();
  const sourceUrl = input.sourceUrl?.trim() || null;
  if (!lessonId || lessonId.length > 160) return { error: "Enter a valid existing lesson id." };
  const questionError = validateQuestions(input.questions);
  if (questionError) return { error: questionError };
  if (!sourceLabel) return { error: "A source or editorial reference is required." };
  if (!validSourceUrl(sourceUrl)) return { error: "Source links must use HTTPS." };

  const admin = createAdminClient();
  const [lesson, current] = await Promise.all([
    admin.from("lessons").select("id").eq("id", lessonId).maybeSingle(),
    admin.from("literacy_quizzes").select("version").eq("lesson_id", lessonId).eq("locale", "en").maybeSingle(),
  ]);
  if (lesson.error) return { error: lesson.error.message };
  if (!lesson.data) return { error: "That lesson id does not exist." };
  if (current.error) return { error: current.error.message };
  const versionError = requireNewerVersion(version, current.data?.version);
  if (versionError) return { error: versionError };

  const { error } = await admin.from("literacy_quizzes").upsert({
    lesson_id: lessonId,
    locale: "en",
    version,
    questions: input.questions,
    source_label: sourceLabel,
    source_url: sourceUrl,
    is_published: true,
    published_by: user.id,
    published_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: "lesson_id,locale" });
  if (error) return { error: error.message };
  revalidatePath("/learning-data/literacy-content");
  return { success: true };
}

export async function publishLiteracyGlossaryTerm(input: {
  id: string;
  version: string;
  term: string;
  fullForm?: string;
  definition: string;
  tags: string[];
  moduleTags?: string[];
  sourceLabel: string;
  sourceUrl?: string;
}) {
  const user = await requireAdmin();
  const id = input.id.trim();
  const version = input.version.trim();
  const term = input.term.trim();
  const definition = input.definition.trim();
  const sourceLabel = input.sourceLabel.trim();
  const sourceUrl = input.sourceUrl?.trim() || null;
  if (!/^[a-z0-9_-]{2,100}$/i.test(id)) return { error: "Use a stable glossary id (letters, digits, _ or -)." };
  if (!term || !definition || !sourceLabel) return { error: "Term, definition, and source/editorial reference are required." };
  if (!Array.isArray(input.tags) || input.tags.some((tag) => typeof tag !== "string" || !tag.trim())) return { error: "Search tags must be a list of non-empty words." };
  if (input.moduleTags && input.moduleTags.some((tag) => !/^MOD-\d{2}$/.test(tag))) return { error: "Module tags must use ids such as MOD-01." };
  if (!validSourceUrl(sourceUrl)) return { error: "Source links must use HTTPS." };

  const admin = createAdminClient();
  const { data: current, error: readError } = await admin.from("literacy_glossary").select("version").eq("id", id).eq("locale", "en").maybeSingle();
  if (readError) return { error: readError.message };
  const versionError = requireNewerVersion(version, current?.version);
  if (versionError) return { error: versionError };
  const { error } = await admin.from("literacy_glossary").upsert({
    id,
    locale: "en",
    version,
    term,
    full_form: input.fullForm?.trim() || null,
    definition,
    tags: input.tags.map((tag) => tag.trim()),
    module_tags: input.moduleTags ?? [],
    source: { label: sourceLabel, ...(sourceUrl ? { url: sourceUrl } : {}) },
    is_published: true,
    published_by: user.id,
    published_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: "id,locale" });
  if (error) return { error: error.message };
  revalidatePath("/learning-data/literacy-content");
  return { success: true };
}

export async function unpublishLiteracyContent(input: { kind: "quiz" | "glossary"; id: string }) {
  const user = await requireAdmin();
  const admin = createAdminClient();
  const table = input.kind === "quiz" ? "literacy_quizzes" : "literacy_glossary";
  const key = input.kind === "quiz" ? "lesson_id" : "id";
  const { data, error } = await admin.from(table).update({ is_published: false, published_by: user.id, updated_at: new Date().toISOString() }).eq(key, input.id).eq("locale", "en").select(key).single();
  if (error) return { error: error.message };
  if (!data) return { error: "Published content was not found." };
  revalidatePath("/learning-data/literacy-content");
  return { success: true };
}
