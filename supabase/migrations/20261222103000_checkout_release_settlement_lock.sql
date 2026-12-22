-- Serialize charge application against checkout release. The wrapper locks the
-- intent row before calling the existing atomic settlement function, so a
-- concurrent release either wins first (and settlement is reconciled) or waits
-- until settlement consumes the intent.
create or replace function public.apply_paystack_subscription_charge_guarded(
  p_reference text,
  p_user_id uuid,
  p_subscription_patch jsonb,
  p_expected_snapshot jsonb default null
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  checkout_intent public.paystack_checkout_intents%rowtype;
begin
  -- Match the existing settlement function's lock order. This also prevents a
  -- deadlock while old and new webhook versions overlap during deployment.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  select * into checkout_intent
  from public.paystack_checkout_intents
  where reference = p_reference
  for update;

  if found then
    if checkout_intent.user_id is distinct from p_user_id then
      return 'stale';
    end if;
    if checkout_intent.released_at is not null then
      return 'released';
    end if;
    if checkout_intent.consumed_at is not null then
      if exists (
        select 1 from public.paystack_applied_charges c
        where c.reference = p_reference and c.user_id = p_user_id
      ) then
        return 'duplicate';
      end if;
      return 'stale';
    end if;
  end if;

  return public.apply_paystack_subscription_charge(
    p_reference,
    p_user_id,
    p_subscription_patch,
    p_expected_snapshot
  );
end;
$$;
revoke all on function public.apply_paystack_subscription_charge_guarded(text, uuid, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.apply_paystack_subscription_charge_guarded(text, uuid, jsonb, jsonb)
  to service_role;
