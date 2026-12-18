begin;

-- Keep every PAYE/SSNIT calculator input in the versioned tax row.
alter table public.tax_config
  add column if not exists nhif_transfer_rate numeric;

alter table public.tax_config
  drop constraint if exists tax_config_nhif_transfer_rate_range;
alter table public.tax_config
  add constraint tax_config_nhif_transfer_rate_range
  check (nhif_transfer_rate is null or (nhif_transfer_rate >= 0 and nhif_transfer_rate <= 1));

comment on column public.tax_config.nhif_transfer_rate is
  'Share of first-tier pension contributions transferred to NHIF; informational calculator value, not an additional employee deduction.';

-- Preserve the current Ghana value. No tax amount or bracket is changed.
update public.tax_config
set nhif_transfer_rate = 0.025
where country = 'ghana' and nhif_transfer_rate is null;

create table if not exists public.literacy_quizzes (
  lesson_id text not null,
  locale text not null default 'en',
  version text not null,
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) > 0),
  source_label text not null,
  source_url text,
  is_published boolean not null default false,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (lesson_id, locale)
);

create table if not exists public.literacy_glossary (
  id text not null,
  locale text not null default 'en',
  version text not null,
  term text not null,
  full_form text,
  definition text not null,
  tags text[] not null default '{}',
  module_tags text[] not null default '{}',
  source jsonb,
  is_published boolean not null default false,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (id, locale),
  check (source is null or jsonb_typeof(source) = 'object')
);

create table if not exists public.literacy_content_history (
  id bigint generated always as identity primary key,
  content_kind text not null check (content_kind in ('quiz', 'glossary')),
  content_id text not null,
  locale text not null default 'en',
  version text not null,
  action text not null check (action in ('publish', 'unpublish')),
  content jsonb not null,
  published_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists literacy_quizzes_published_locale_idx
  on public.literacy_quizzes (locale, lesson_id) where is_published is true;
create index if not exists literacy_glossary_published_locale_term_idx
  on public.literacy_glossary (locale, term) where is_published is true;

alter table public.literacy_quizzes enable row level security;
alter table public.literacy_glossary enable row level security;
alter table public.literacy_content_history enable row level security;

revoke all on table public.literacy_quizzes, public.literacy_glossary from anon, authenticated;
grant select on table public.literacy_quizzes, public.literacy_glossary to anon, authenticated;
grant all on table public.literacy_quizzes, public.literacy_glossary to service_role;

create policy literacy_quizzes_published_select on public.literacy_quizzes
  for select to anon, authenticated using (is_published is true);
create policy literacy_glossary_published_select on public.literacy_glossary
  for select to anon, authenticated using (is_published is true);

revoke all on table public.literacy_content_history from anon, authenticated;
grant all on table public.literacy_content_history to service_role;

create or replace function public.record_literacy_content_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_data jsonb := to_jsonb(new);
  previous_data jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  content_id text;
begin
  if tg_argv[0] = 'quiz' then
    content_id := row_data ->> 'lesson_id';
  else
    content_id := row_data ->> 'id';
  end if;
  if coalesce((row_data ->> 'is_published')::boolean, false)
     or coalesce((previous_data ->> 'is_published')::boolean, false) then
    insert into public.literacy_content_history
      (content_kind, content_id, locale, version, action, content, published_by)
    values
      (tg_argv[0], content_id, coalesce(row_data ->> 'locale', 'en'), row_data ->> 'version',
       case when coalesce((row_data ->> 'is_published')::boolean, false) then 'publish' else 'unpublish' end,
       row_data, nullif(row_data ->> 'published_by', '')::uuid);
  end if;
  return new;
end;
$$;
revoke all on function public.record_literacy_content_history() from public, anon, authenticated;

create trigger literacy_quiz_content_history
  after insert or update on public.literacy_quizzes
  for each row execute function public.record_literacy_content_history('quiz');
create trigger literacy_glossary_content_history
  after insert or update on public.literacy_glossary
  for each row execute function public.record_literacy_content_history('glossary');

comment on table public.literacy_quizzes is
  'Versioned, locale-aware quiz sets. Clients can read only published rows; admins publish through guarded server actions.';
comment on table public.literacy_glossary is
  'Versioned, locale-aware glossary terms. Clients can read only published rows; admins publish through guarded server actions.';
comment on table public.literacy_content_history is
  'Service-role-only append history of admin-published quiz and glossary content.';

commit;
