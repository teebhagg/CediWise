begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_temp;
select no_plan();
\set budget_history_include_fixture on
\ir fixtures/budget_history_api.sql

set local role authenticated;
select pg_temp.as_owner('A');
select pg_temp.make_cycle('A','cycle-a','2026-11-01');
select pg_temp.make_tx('tx-a','A','cycle-a','2026-11-02 10:00Z','lunch',null,'needs');
select is((select version from public.budget_transactions where id=pg_temp.key('tx-a')),1::bigint,'new expense starts at version 1');

select is((select outcome from public.apply_budget_mutation(pg_temp.key('i1'),'transaction','update',pg_temp.key('tx-a'),
  '{"amount":20,"expected_version":1}')),'applied','edit with the current version applies');
select is((select version from public.budget_transactions where id=pg_temp.key('tx-a')),2::bigint,'update bumps the version');

select is((select outcome from public.apply_budget_mutation(pg_temp.key('i2'),'transaction','update',pg_temp.key('tx-a'),
  '{"amount":22,"expected_version":1}')),'conflict','edit from a stale version is refused');
select is((select amount from public.budget_transactions where id=pg_temp.key('tx-a'))::numeric,20::numeric,'refused edit changes nothing');
select is((select outcome from public.read_budget_mutation_receipt(pg_temp.key('i2'))),'conflict','retry reads the same outcome');

select is((select outcome from public.apply_budget_mutation(pg_temp.key('i3'),'transaction','update',pg_temp.key('tx-a'),
  '{"amount":23}')),'applied','older clients without a version still apply');

update public.budget_transactions set version=1, amount=24 where id=pg_temp.key('tx-a');
select is((select version from public.budget_transactions where id=pg_temp.key('tx-a')),4::bigint,'a writer cannot set the version back');

select is((select r.rows->0->>'version' from public.read_budget_history_page() r),'4','history returns the version');
select is((select outcome from public.apply_budget_mutation(pg_temp.key('i4'),'transaction','update',pg_temp.key('missing'),
  '{"amount":1,"expected_version":1}')),'not_found','a removed expense is still not_found');

select pg_temp.as_owner('B');
select is((select count(*) from public.budget_transactions where id=pg_temp.key('tx-a')),0::bigint,
  'another account cannot read the expense directly');
select is((select outcome from public.apply_budget_mutation(pg_temp.key('i6'),'transaction','update',pg_temp.key('tx-a'),
  '{"amount":99,"expected_version":4}')),'not_found','another account cannot edit it');
select is((select outcome from public.apply_budget_mutation(pg_temp.key('other-delete'),'transaction','delete',pg_temp.key('tx-a'),
  '{"expected_version":4}')),'not_found','another account cannot delete it through the mutation API');
with deleted as (
  delete from public.budget_transactions where id=pg_temp.key('tx-a') returning id
)
select is((select count(*) from deleted),0::bigint,'another account cannot delete the expense directly');

select pg_temp.as_owner('A');
select is((select outcome from public.apply_budget_mutation(pg_temp.key('d1'),'transaction','delete',pg_temp.key('tx-a'),
  '{"expected_version":1}')),'conflict','delete from a stale version is refused');
select is((select count(*) from public.budget_transactions where id=pg_temp.key('tx-a')),1::bigint,'refused delete keeps the expense');
select is((select outcome from public.read_budget_mutation_receipt(pg_temp.key('d1'))),'conflict','delete retry reads the same outcome');
select is((select outcome from public.apply_budget_mutation(pg_temp.key('d2'),'transaction','delete',pg_temp.key('tx-a'),
  '{"expected_version":4}')),'applied','delete with the current version applies');
select is((select outcome from public.apply_budget_mutation(pg_temp.key('d3'),'transaction','delete',pg_temp.key('tx-a'),
  '{"expected_version":4}')),'not_found','deleting a removed expense is not_found');
select pg_temp.make_tx('tx-old','A','cycle-a','2026-11-03 10:00Z','taxi',null,'needs');
select is((select outcome from public.apply_budget_mutation(pg_temp.key('d4'),'transaction','delete',pg_temp.key('tx-old'),
  '{}')),'applied','older clients without a version can still delete');

select * from finish();
rollback;
