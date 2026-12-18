begin;

-- profiles mirrors the subscription; only server code may set these fields. The values are
-- ignored rather than refused so app versions that send a whole row keep working.
create or replace function public.keep_profile_billing_fields() returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.tier := 'free';
      new.trial_ends_at := null;
      new.trial_granted := false;
      new.pending_tier := null;
      new.pending_tier_start_date := null;
    else
      new.tier := old.tier;
      new.trial_ends_at := old.trial_ends_at;
      new.trial_granted := old.trial_granted;
      new.pending_tier := old.pending_tier;
      new.pending_tier_start_date := old.pending_tier_start_date;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_keep_billing_fields on public.profiles;
create trigger profiles_keep_billing_fields
  before insert or update on public.profiles
  for each row execute function public.keep_profile_billing_fields();

commit;
