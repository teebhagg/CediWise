begin;

select plan(12);

insert into auth.users (id, aud, role, email, encrypted_password)
values
  ('00000000-0000-0000-0000-000000000901', 'authenticated', 'authenticated', 'sme-sync-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000902', 'authenticated', 'authenticated', 'sme-sync-b@example.invalid', '');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000901', true);

select lives_ok(
  $$insert into public.sme_transactions (
    id, user_id, type, amount, description, category, transaction_date,
    vat_applicable, vat_amount
  ) values (
    '00000000-0000-0000-0000-000000000911',
    '00000000-0000-0000-0000-000000000901',
    'income', 125, 'Ledger retry fixture', 'Sales', '2026-11-28', true, 0
  )$$,
  'authenticated owner can create an SME transaction'
);

select is(
  (select count(*)::integer from public.sme_transactions where id = '00000000-0000-0000-0000-000000000911'),
  1,
  'first delivery creates one transaction'
);

select lives_ok(
  $$update public.sme_transactions set amount = 150
    where id = '00000000-0000-0000-0000-000000000911'$$,
  'a later edit can update the existing transaction'
);

reset role;
create temporary table sme_transaction_retry_snapshot on commit drop as
  select user_id, amount, updated_at
  from public.sme_transactions
  where id = '00000000-0000-0000-0000-000000000911';
grant select on sme_transaction_retry_snapshot to authenticated;
create temporary table sme_transaction_replay_result (
  scenario text primary key,
  affected integer not null
);
grant insert, select on sme_transaction_replay_result to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000901', true);

with replay as (
    insert into public.sme_transactions (
      id, user_id, type, amount, description, category, transaction_date,
      vat_applicable, vat_amount
    ) values (
      '00000000-0000-0000-0000-000000000911',
      '00000000-0000-0000-0000-000000000901',
      'income', 125, 'Ledger retry fixture', 'Sales', '2026-11-28', true, 0
    ) on conflict (id) do nothing
    returning id
  )
insert into sme_transaction_replay_result (scenario, affected)
select 'same_owner', count(*)::integer from replay;

select is(
  (select affected from sme_transaction_replay_result where scenario = 'same_owner'),
  0,
  'replaying the stable client transaction ID affects no row and cannot fire update triggers'
);

select is(
  (select count(*)::integer from public.sme_transactions where id = '00000000-0000-0000-0000-000000000911'),
  1,
  'duplicate delivery still leaves exactly one transaction'
);

select is(
  (select amount from public.sme_transactions where id = '00000000-0000-0000-0000-000000000911'),
  150::numeric,
  'replay preserves a newer edit instead of overwriting it'
);

select is(
  (select updated_at from public.sme_transactions where id = '00000000-0000-0000-0000-000000000911'),
  (select updated_at from sme_transaction_retry_snapshot),
  'duplicate replay does not fire the update trigger'
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000902', true);

select is(
  (select count(*)::integer from public.sme_transactions where id = '00000000-0000-0000-0000-000000000911'),
  0,
  'another account cannot read the transaction'
);

select lives_ok(
  $$update public.sme_transactions
    set amount = 900
    where id = '00000000-0000-0000-0000-000000000911'
      and user_id = '00000000-0000-0000-0000-000000000901'$$,
  'another account cannot update the transaction through RLS'
);

with replay as (
    insert into public.sme_transactions (
      id, user_id, type, amount, description, category, transaction_date
    ) values (
      '00000000-0000-0000-0000-000000000911',
      '00000000-0000-0000-0000-000000000902',
      'income', 900, 'Other owner replay', 'Sales', '2026-11-28'
    ) on conflict (id) do nothing
    returning id
  )
insert into sme_transaction_replay_result (scenario, affected)
select 'other_owner', count(*)::integer from replay;

select is(
  (select affected from sme_transaction_replay_result where scenario = 'other_owner'),
  0,
  'another account cannot insert or overwrite the existing client transaction ID'
);

reset role;

select is(
  (select count(*)::integer from public.sme_transactions
    where id = '00000000-0000-0000-0000-000000000911'
      and user_id = '00000000-0000-0000-0000-000000000901'),
  1,
  'cross-account replay leaves the original owner unchanged'
);

select is(
  (select amount from public.sme_transactions where id = '00000000-0000-0000-0000-000000000911'),
  150::numeric,
  'cross-account replay leaves the newer amount unchanged'
);

select * from finish();
rollback;
