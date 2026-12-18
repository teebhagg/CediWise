-- Require iOS 0.3.2: builds older than it are forced to update, and the subscription
-- write lock would otherwise break their downgrade and cancel with no prompt.
-- Release gate: 0.3.2 must be live in the App Store before this migration reaches production.
-- Empty table (fresh database, CI, rehearsal): nothing to activate, so skip.
-- Once iOS rows exist, a missing 0.3.2 row is an error.
do $$
begin
  if not exists (select 1 from public.app_versions where platform = 'ios') then
    raise notice 'No iOS app_versions rows; skipping iOS 0.3.2 requirement.';
    return;
  end if;

  if not exists (
    select 1 from public.app_versions where platform = 'ios' and version = '0.3.2'
  ) then
    raise exception 'iOS 0.3.2 has no app_versions row; refusing to activate a missing version';
  end if;

  update public.app_versions
  set is_active = false
  where platform = 'ios' and is_active = true;

  update public.app_versions
  set is_active = true, requires_update = true, minimum_supported_version = '0.3.2'
  where id = (
    select id from public.app_versions
    where platform = 'ios' and version = '0.3.2'
    order by created_at desc, id desc
    limit 1
  );
end $$;
