alter table public.lessons
  add column if not exists last_verified_at date;

comment on column public.lessons.last_verified_at is
  'Date a qualified reviewer last verified lesson claims. NULL means no verification date has been recorded.';
