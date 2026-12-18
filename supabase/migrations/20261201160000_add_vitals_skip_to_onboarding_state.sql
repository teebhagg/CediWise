alter table public.user_onboarding_state
  add column if not exists vitals_skipped boolean not null default false;
