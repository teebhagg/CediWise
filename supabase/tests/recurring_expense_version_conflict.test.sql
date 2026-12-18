begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_temp;
select no_plan();
\set budget_history_include_fixture on
\ir fixtures/budget_history_api.sql

set local role authenticated;
select pg_temp.as_owner('A');
insert into public.recurring_expenses(id,user_id,name,amount,frequency,bucket,start_date,end_date)
values(pg_temp.key('versioned-bill'),pg_temp.key('A'),'Rent',100,'monthly','needs','2026-01-01',null);
select is((select version from public.recurring_expenses where id=pg_temp.key('versioned-bill')),1::bigint,
  'recurring expense starts at version 1');

select is((select outcome from public.apply_budget_mutation(pg_temp.key('recurring-update-1'),'recurring_expense','update',
  pg_temp.key('versioned-bill'),' {"amount":125,"expected_version":1}'::jsonb)),'applied','update with current version applies');
select is((select version from public.recurring_expenses where id=pg_temp.key('versioned-bill')),2::bigint,
  'recurring update advances version');
select is((select outcome from public.apply_budget_mutation(pg_temp.key('recurring-update-1'),'recurring_expense','update',
  pg_temp.key('versioned-bill'),' {"amount":125,"expected_version":1}'::jsonb)),'applied','retry reuses the immutable applied receipt');
select is((select version from public.recurring_expenses where id=pg_temp.key('versioned-bill')),2::bigint,
  'idempotent retry does not apply the update twice');

select is((select outcome from public.apply_budget_mutation(pg_temp.key('recurring-update-stale'),'recurring_expense','update',
  pg_temp.key('versioned-bill'),' {"amount":150,"expected_version":1}'::jsonb)),'conflict','stale queued update receives a conflict');
select is((select amount from public.recurring_expenses where id=pg_temp.key('versioned-bill')),125::numeric,
  'stale update leaves the server row unchanged');
select is((select outcome from public.read_budget_mutation_receipt(pg_temp.key('recurring-update-stale'))),
  'conflict','retry reads the immutable conflict receipt');

update public.recurring_expenses set amount=140 where id=pg_temp.key('versioned-bill');
select is((select version from public.recurring_expenses where id=pg_temp.key('versioned-bill')),3::bigint,
  'legacy direct updates remain compatible and advance the version');
select is((select outcome from public.apply_budget_mutation(pg_temp.key('recurring-update-old'),'recurring_expense','update',
  pg_temp.key('versioned-bill'),' {"amount":160,"expected_version":2}'::jsonb)),'conflict',
  'legacy update cannot make an older queued edit overwrite a newer row');

select pg_temp.as_owner('B');
select is((select outcome from public.apply_budget_mutation(pg_temp.key('recurring-update-other-owner'),'recurring_expense','update',
  pg_temp.key('versioned-bill'),' {"amount":200,"expected_version":3}'::jsonb)),'not_found',
  'another owner cannot update the recurring expense');

select pg_temp.as_owner('A');
select throws_ok($$select public.apply_budget_mutation(pg_temp.key('recurring-invalid-range'),'recurring_expense','update',
  pg_temp.key('versioned-bill'),' {"end_date":"2025-12-31","expected_version":3}'::jsonb)$$,
  '23514',null,'invalid recurring date range is rejected');

select * from finish();
rollback;
