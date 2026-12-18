import AsyncStorage from "@react-native-async-storage/async-storage";
import { GLOSSARY, type GlossaryTerm } from "@/constants/glossary";
import { LESSON_QUIZZES } from "@/constants/quizzes";
import type { QuizQuestion } from "@/types/literacy";
import { supabase } from "@/utils/supabase";

export const LITERACY_CONTENT_CACHE_KEY = "cediwise_literacy_published_content_v1";

type PublishedContent = {
  quizzes: Record<string, QuizQuestion[]>;
  quizVersions: Record<string, string>;
  glossary: GlossaryTerm[];
};

type CachedContent = {
  version: 1;
  quizzes: { lesson_id: string; version: string; questions: QuizQuestion[] }[];
  glossary: GlossaryTerm[];
  fetched_at: string;
};

const bundledContent = (): PublishedContent => ({
  quizzes: LESSON_QUIZZES as Record<string, QuizQuestion[]>,
  quizVersions: {},
  glossary: GLOSSARY,
});

function isQuestion(value: unknown): value is QuizQuestion {
  if (!value || typeof value !== "object") return false;
  const question = value as Partial<QuizQuestion>;
  const source = question.source as { label?: unknown; url?: unknown } | null | undefined;
  const validSource = source === undefined || (source !== null && typeof source === "object" &&
    typeof source.label === "string" &&
    (source.url === undefined || (typeof source.url === "string" && source.url.startsWith("https://"))));
  return typeof question.id === "string" && question.id.length > 0 &&
    typeof question.question === "string" && question.question.trim().length > 0 &&
    Array.isArray(question.options) && question.options.length >= 2 &&
    question.options.every((option) => typeof option === "string" && option.trim().length > 0) &&
    Number.isInteger(question.correctIndex) && question.correctIndex! >= 0 &&
    question.correctIndex! < question.options.length &&
    typeof question.explanation === "string" && question.explanation.trim().length > 0 &&
    (question.did_you_know === undefined || typeof question.did_you_know === "string") &&
    validSource;
}

function isGlossaryTerm(value: unknown): value is GlossaryTerm {
  if (!value || typeof value !== "object") return false;
  const term = value as Partial<GlossaryTerm>;
  const source = term.source as { label?: unknown; url?: unknown } | null | undefined;
  const validSource = source === undefined || source === null || (typeof source === "object" &&
    typeof source.label === "string" &&
    (source.url === undefined || (typeof source.url === "string" && source.url.startsWith("https://"))));
  return typeof term.id === "string" && term.id.trim().length > 0 &&
    typeof term.term === "string" && term.term.trim().length > 0 &&
    typeof term.definition === "string" && term.definition.trim().length > 0 &&
    Array.isArray(term.tags) && term.tags.every((tag) => typeof tag === "string") &&
    (term.module_tags === undefined || (Array.isArray(term.module_tags) && term.module_tags.every((tag) => typeof tag === "string"))) &&
    validSource;
}

function mergeContent(
  quizRows: CachedContent["quizzes"],
  glossaryRows: GlossaryTerm[],
): PublishedContent {
  const bundled = bundledContent();
  const quizzes = { ...bundled.quizzes };
  const quizVersions: Record<string, string> = {};
  for (const row of quizRows) {
    if (!row.lesson_id || !row.version || !Array.isArray(row.questions) || !row.questions.every(isQuestion)) continue;
    quizzes[row.lesson_id] = row.questions;
    quizVersions[row.lesson_id] = row.version;
  }

  const glossaryById = new Map(bundled.glossary.map((term) => [term.id, term]));
  for (const term of glossaryRows) {
    if (isGlossaryTerm(term)) glossaryById.set(term.id, term);
  }
  return { quizzes, quizVersions, glossary: [...glossaryById.values()] };
}

async function readCachedContent(): Promise<PublishedContent> {
  try {
    const raw = await AsyncStorage.getItem(LITERACY_CONTENT_CACHE_KEY);
    if (!raw) return bundledContent();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !((parsed as CachedContent).version === 1)) return bundledContent();
    const cached = parsed as CachedContent;
    return mergeContent(
      Array.isArray(cached.quizzes) ? cached.quizzes.filter((row) =>
        row && typeof row.lesson_id === "string" && typeof row.version === "string" &&
        Array.isArray(row.questions) && row.questions.every(isQuestion)
      ) : [],
      Array.isArray(cached.glossary) ? cached.glossary.filter(isGlossaryTerm) : [],
    );
  } catch {
    return bundledContent();
  }
}

/** Loads published content; malformed or unavailable remote rows leave bundled content usable. */
export async function loadPublishedLiteracyContent(): Promise<PublishedContent> {
  const cached = await readCachedContent();
  if (!supabase) return cached;

  try {
    const [quizResult, glossaryResult] = await Promise.all([
      supabase.from("literacy_quizzes")
        .select("lesson_id, version, questions")
        .eq("locale", "en")
        .eq("is_published", true),
      supabase.from("literacy_glossary")
        .select("id, term, full_form, definition, tags, module_tags, source")
        .eq("locale", "en")
        .eq("is_published", true),
    ]);
    if (quizResult.error || glossaryResult.error) return cached;

    const quizRows = (quizResult.data ?? []).filter((row) =>
      typeof row.lesson_id === "string" && typeof row.version === "string" &&
      Array.isArray(row.questions) && row.questions.every(isQuestion)
    ) as CachedContent["quizzes"];
    const glossaryRows = (glossaryResult.data ?? []).filter(isGlossaryTerm) as GlossaryTerm[];
    const content = mergeContent(quizRows, glossaryRows);
    const cache: CachedContent = {
      version: 1,
      quizzes: quizRows,
      glossary: glossaryRows,
      fetched_at: new Date().toISOString(),
    };
    try {
      await AsyncStorage.setItem(LITERACY_CONTENT_CACHE_KEY, JSON.stringify(cache));
    } catch {
      // The network response is still usable for this session if local storage is full.
    }
    return content;
  } catch {
    return cached;
  }
}
