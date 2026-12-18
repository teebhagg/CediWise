-- The budget automation choice follows the account, so a reinstall cannot turn automatic
-- moves to Savings back on. Null means the user has never chosen.
alter table public.profiles
  add column if not exists budget_engine_mode text
  check (budget_engine_mode in ('recommend_only', 'auto_apply_safe_rules', 'manual_off'));

notify pgrst, 'reload schema';
