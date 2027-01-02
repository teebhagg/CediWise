-- Money projects: one money task done with the user's own numbers. The first is saving for a
-- rent advance. Amounts put aside are ordinary budget entries; only the plan is stored here.
create table if not exists public.money_projects (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('rent_advance')),
  status text not null default 'active' check (status in ('active', 'done', 'stopped')),
  monthly_rent numeric not null check (monthly_rent > 0 and monthly_rent < 1000000000),
  advance_months smallint not null check (advance_months between 1 and 60),
  saved_before numeric not null default 0 check (saved_before >= 0 and saved_before < 1000000000000),
  due_date date not null,
  started_at timestamptz not null,
  -- Set once the plan has been added to the budget.
  budget_linked_at timestamptz,
  -- Start date of the latest budget month answered with "not this month".
  skipped_cycle_start date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One active project of each type for each person.
create unique index if not exists money_projects_one_active_idx
  on public.money_projects (user_id, kind) where status = 'active';
create index if not exists money_projects_user_id_idx on public.money_projects (user_id);

alter table public.money_projects enable row level security;
create policy money_projects_select_own on public.money_projects
  for select to authenticated using (user_id = (select auth.uid()));
create policy money_projects_insert_own on public.money_projects
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy money_projects_update_own on public.money_projects
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.money_projects from anon, authenticated;
grant select, insert, update on public.money_projects to authenticated;
grant select on public.money_projects to service_role;

comment on table public.money_projects is
  'Money project plans, kept until account deletion and through a budget reset; rows are private to their owner.';
