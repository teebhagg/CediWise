alter table public.user_lesson_progress
  add column if not exists lesson_version text,
  add column if not exists quiz_score_version text;

comment on column public.user_lesson_progress.lesson_version is
  'Lesson content version associated with the latest completion update. NULL identifies legacy progress with unknown version.';

comment on column public.user_lesson_progress.quiz_score_version is
  'Lesson content version used for this quiz score. NULL identifies a legacy or absent score version.';
