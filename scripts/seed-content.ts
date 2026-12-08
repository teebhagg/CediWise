/**
 * seed-content.ts
 *
 * Idempotent seed script — upserts lesson content (the `content` jsonb column)
 * into the Supabase `public.lessons` table. Reads the corrected content from
 * `cediwise-mobile-app/content/bundledLessons.json`.
 *
 * Prerequisites:
 *   1. The `lessons` table must already have a `content jsonb` column
 *      (added by 2026-02-22_lessons_content.sql migration).
 *   2. Run `seed-lessons.ts` first to ensure all lesson rows exist.
 *   3. Create scripts/.env (see below) — never commit this file!
 *
 * scripts/.env:
 *   SUPABASE_URL=https://your-project.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIs...
 *
 * Run:
 *   npx tsx scripts/seed-content.ts
 */

import { createClient } from "@supabase/supabase-js";
import * as fs from "fs";
import * as path from "path";

// ─── Load .env ────────────────────────────────────────────────────────────────

function loadEnv(envPath: string): Record<string, string> {
  if (!fs.existsSync(envPath)) return {};
  const raw = fs.readFileSync(envPath, "utf-8");
  const env: Record<string, string> = {};
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed
      .slice(eqIdx + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    env[key] = value;
  }
  return env;
}

const envFile = path.join(__dirname, ".env");
const envVars = loadEnv(envFile);

const SUPABASE_URL = envVars.SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  envVars.SUPABASE_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  "";

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    "\n❌  Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.\n" +
      "    Create scripts/.env with both values, or set them as environment variables.\n"
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

// ─── Load bundled content ─────────────────────────────────────────────────────

const bundledPath = path.resolve(
  __dirname,
  "..",
  "cediwise-mobile-app",
  "content",
  "bundledLessons.json"
);

if (!fs.existsSync(bundledPath)) {
  console.error(`\n❌  bundledLessons.json not found at: ${bundledPath}\n`);
  process.exit(1);
}

type LessonContent = {
  schema_version: string;
  sections: unknown[];
};

const bundled: Record<string, LessonContent> = JSON.parse(
  fs.readFileSync(bundledPath, "utf-8")
);

const lessonIds = Object.keys(bundled).sort();
console.log(`\n🌱  Seeding content for ${lessonIds.length} lessons to ${SUPABASE_URL}\n`);

// ─── Seed runner ──────────────────────────────────────────────────────────────

async function seedContent(): Promise<void> {
  let successCount = 0;
  let skipCount = 0;
  let errorCount = 0;

  for (const lessonId of lessonIds) {
    const content = bundled[lessonId];

    // Validate content structure
    if (!content || !content.schema_version || !Array.isArray(content.sections)) {
      console.warn(`  ⚠  ${lessonId} — invalid content structure, skipping`);
      skipCount++;
      continue;
    }

    // Check if lesson exists in the table first
    const { data: existing, error: lookupError } = await supabase
      .from("lessons")
      .select("id")
      .eq("id", lessonId)
      .maybeSingle();

    if (lookupError) {
      console.error(`  ✗  ${lessonId} — lookup failed: ${lookupError.message}`);
      errorCount++;
      continue;
    }

    if (!existing) {
      console.warn(`  ⚠  ${lessonId} — lesson row does not exist, skipping (run seed-lessons.ts first)`);
      skipCount++;
      continue;
    }

    // Upsert just the content column
    const { error } = await supabase
      .from("lessons")
      .update({ content })
      .eq("id", lessonId);

    if (error) {
      console.error(`  ✗  ${lessonId} — ${error.message}`);
      errorCount++;
    } else {
      const sectionCount = content.sections.length;
      console.log(`  ✓  ${lessonId}  (${sectionCount} sections)`);
      successCount++;
    }
  }

  console.log(`\n─────────────────────────────────────────────`);
  console.log(`  ✅  ${successCount} lessons content upserted`);
  if (skipCount > 0) console.log(`  ⚠   ${skipCount} lessons skipped`);
  if (errorCount > 0) console.log(`  ❌  ${errorCount} lessons failed`);
  console.log(`─────────────────────────────────────────────\n`);

  if (errorCount > 0) process.exit(1);
}

seedContent().catch((err) => {
  console.error("\n❌  Unexpected error:", err);
  process.exit(1);
});
