begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_temp;
select no_plan();
\set budget_history_include_fixture on
\ir fixtures/budget_history_api.sql

set local role anon;
select ok(not has_function_privilege(current_user,
  'public.read_budget_history_page(bigint,timestamptz,uuid,int,text,text,uuid,timestamptz,timestamptz,date,date,text)',
  'execute'), 'anon cannot read history');
select ok(not has_table_privilege(current_user,'public.budget_history_revisions','select'), 'anon cannot read revisions');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname like 'read_budget_history_%'
    and has_function_privilege(current_user,p.oid,'execute')),0::bigint,'anon denied every history RPC');
reset role;

set local role authenticated;
select pg_temp.as_owner('A');
select is(public.read_budget_history_revision(), 0::bigint, 'initial owner revision');
select results_eq('select revision,rows,next_cursor,has_more from public.read_budget_history_page()',
  $$values (0::bigint,'[]'::jsonb,null::jsonb,false)$$,'empty page retains the checked revision');
select pg_temp.make_cycle('A','cycle-a','2026-11-01');
select is(public.read_budget_history_revision(), 1::bigint, 'cycle insert advances revision');
update public.budget_cycles set payday_day=2 where id=pg_temp.key('cycle-a');
select is(public.read_budget_history_revision(), 2::bigint, 'cycle update advances revision');
insert into public.budget_categories(id,user_id,cycle_id,bucket,name)
values(pg_temp.key('cat-a'),pg_temp.key('A'),pg_temp.key('cycle-a'),'needs','Home Food');
select is(public.read_budget_history_revision(), 3::bigint, 'category insert advances revision');
update public.budget_categories set name='Home Food & Drink' where id=pg_temp.key('cat-a');
select is(public.read_budget_history_revision(), 4::bigint, 'category rename advances revision');
select pg_temp.make_tx('tx-a','A','cycle-a','2026-10-01 00:15Z','50%_off\sale','cat-a','wants');
select is(public.read_budget_history_revision(), 5::bigint, 'transaction insert advances revision');
update public.budget_transactions set amount=2 where id=pg_temp.key('tx-a');
select is(public.read_budget_history_revision(), 6::bigint, 'transaction update advances revision');
select is((public.insert_budget_rollover_deposit(6,(select revision from public.read_budget_rollover_income_revision()),
  pg_temp.key('rollover-a'),pg_temp.key('cycle-a'),98,100,
  'Cycle rollover',now(),now())->>'outcome'),'inserted','revision-checked rollover deposit is inserted');
select is((public.insert_budget_rollover_deposit(6,(select revision from public.read_budget_rollover_income_revision()),
  pg_temp.key('rollover-retry'),pg_temp.key('cycle-a'),98,100,
  'Cycle rollover',now(),now())->>'outcome'),'already_recorded','rollover retry returns the existing deposit');
select throws_ok($$insert into public.vault_deposits(id,user_id,source,amount,source_cycle_id)
  values(pg_temp.key('rollover-bypass'),pg_temp.key('A'),'cycle_rollover',98,pg_temp.key('cycle-a'))$$,
  '42501','cycle rollover deposits must use the guarded budget API','direct legacy rollover insert is rejected');
select throws_ok($$update public.vault_deposits set amount=97
  where id=pg_temp.key('rollover-a')$$,
  '42501','cycle rollover deposits must use the guarded budget API','unguarded rollover amount update is rejected');
select pg_temp.make_cycle('A','cycle-half-cent','2026-12-01');
insert into public.budget_transactions(id,user_id,cycle_id,bucket,amount,occurred_at)
values(pg_temp.key('tx-half-cent'),pg_temp.key('A'),pg_temp.key('cycle-half-cent'),'needs',1.125,'2026-12-02 12:00Z');
create temp table pgtap_half_cent_revision(revision bigint) on commit drop;
insert into pgtap_half_cent_revision select public.read_budget_history_revision();
create temp table pgtap_income_revision(revision bigint) on commit drop;
insert into pgtap_income_revision select revision from public.read_budget_rollover_income_revision();
select is((public.insert_budget_rollover_deposit((select revision from pgtap_half_cent_revision),
  (select revision from pgtap_income_revision),
  pg_temp.key('rollover-half-cent'),pg_temp.key('cycle-half-cent'),98.88,100)->>'outcome'),
  'inserted','half-cent spending rounds to the same amount as the mobile calculation');
select is((select item->>'exact_total' from jsonb_array_elements((
  select cycles from public.read_budget_cycle_totals(array[pg_temp.key('cycle-half-cent')],public.read_budget_history_revision())
)) item),'1.125','cycle totals expose the exact numeric sum for rollover calculation');
select is((select amount from public.vault_deposits where id=pg_temp.key('rollover-half-cent')),
  98.88::numeric,'server stores the normalized half-cent rollover amount');
update public.budget_transactions set amount=2 where id=pg_temp.key('tx-half-cent');
select is((public.insert_budget_rollover_deposit((select revision from pgtap_half_cent_revision),
  (select revision from pgtap_income_revision),
  pg_temp.key('rollover-half-cent'),pg_temp.key('cycle-half-cent'),98.88,100)->>'outcome'),
  'already_recorded','lost-response retry confirms the stable deposit after later history changes');
create temp table pgtap_stale_income_revision(revision bigint) on commit drop;
insert into pgtap_stale_income_revision select revision from public.read_budget_rollover_income_revision();
insert into public.income_sources(id,user_id,name,type,amount,apply_deductions)
values(pg_temp.key('income-a'),pg_temp.key('A'),'Salary','primary',100,false);
update public.income_sources set amount=200 where id=pg_temp.key('income-a');
select throws_ok($$select public.insert_budget_rollover_deposit(public.read_budget_history_revision(),
  (select revision from pgtap_stale_income_revision),pg_temp.key('rollover-stale-income'),
  pg_temp.key('cycle-half-cent'),98,100)$$,
  'PGRST','{"code":"40001","message":"income changed while verifying the rollover","details":null,"hint":null}','stale income revision is rejected even with fresh history revision');
select pg_temp.make_cycle('A','cycle-delete-rollover','2027-01-01');
select is((public.insert_budget_rollover_deposit(public.read_budget_history_revision(),
  (select revision from public.read_budget_rollover_income_revision()),
  pg_temp.key('rollover-delete-cycle'),pg_temp.key('cycle-delete-rollover'),100,100)->>'outcome'),
  'inserted','cycle deletion fixture creates a guarded rollover');
delete from public.budget_cycles where id=pg_temp.key('cycle-delete-rollover');
select is((select source_cycle_id from public.vault_deposits where id=pg_temp.key('rollover-delete-cycle')),
  null::uuid,'foreign-key cycle deletion still preserves the vault entry');
select throws_ok($$select public.insert_budget_rollover_deposit(5,(select revision from public.read_budget_rollover_income_revision()),
  pg_temp.key('rollover-stale'),pg_temp.key('cycle-a'),98,100)$$,
  'PGRST','{"code":"40001","message":"budget history revision changed","details":null,"hint":null}','rollover rejects a stale history revision');
select throws_ok($$select public.insert_budget_rollover_deposit(public.read_budget_history_revision(),(select revision from public.read_budget_rollover_income_revision()),
  pg_temp.key('rollover-wrong'),pg_temp.key('cycle-a'),99,100)$$,
  'PGRST','{"code":"40001","message":"rollover amount does not match current cycle spending","details":null,"hint":null}','rollover rejects mismatched cycle totals');
select is((select categories->0->>'name' from public.read_budget_history_setup(public.read_budget_history_revision())), 'Home Food & Drink', 'setup returns current category');
select is((select cycles->0->>'id' from public.read_budget_history_setup(public.read_budget_history_revision())), pg_temp.key('cycle-a')::text, 'setup returns own cycle');

select pg_temp.as_owner('B');
select is(public.read_budget_history_revision(), 0::bigint, 'other owner revision stays independent');
select pg_temp.make_cycle('B','cycle-b','2026-11-01');
select pg_temp.make_tx('tx-b','B','cycle-b','2026-09-01','owner B secret');
select is((select count(*) from public.budget_history_revisions),1::bigint,'revision RLS hides other owners');
select throws_ok($$update public.budget_history_revisions set revision=9000$$,'42501',null,'authenticated cannot forge revision');
select is((select rows->0->>'id' from public.read_budget_history_page()),pg_temp.key('tx-b')::text,'B reads only own transaction');
select is((select categories from public.read_budget_history_setup()), '[]'::jsonb, 'B cannot read A setup categories');
select is((select rows from public.read_budget_history_rows(2,array[pg_temp.key('tx-a')])), '[]'::jsonb, 'ID lookup hides other owner');
select throws_ok($$select public.read_budget_history_page(p_cycle_id=>pg_temp.key('cycle-a'))$$,
  '22023','unknown budget cycle','foreign cycle ID rejected');
select pg_temp.as_owner('A');
select is((select rows from public.read_budget_history_page(p_search=>'owner B secret')),'[]'::jsonb,'B note hidden in A search');
select is((select rows->0->>'id' from public.read_budget_history_page(p_search=>'fOOd & dRInk')),
  pg_temp.key('tx-a')::text,'case-insensitive category search');
select is((select rows->0->>'id' from public.read_budget_history_page(p_search=>'%_off\s')),
  pg_temp.key('tx-a')::text,'literal note metacharacters');
select is((select rows from public.read_budget_history_page(p_search=>'%off')),'[]'::jsonb,'percent does not match intervening characters');
select is((select rows from public.read_budget_history_page(p_search=>'50__off')),'[]'::jsonb,'underscore is literal');
select is((select rows from public.read_budget_history_page(p_bucket=>'savings')),'[]'::jsonb,'bucket filter');
select is((select months from public.read_budget_history_months(public.read_budget_history_revision(),null,'wants','America/New_York')),
  '["2026-09-01"]'::jsonb,'distinct months use device timezone');
select is((select jsonb_array_length(rows) from public.read_budget_history_page(
  p_month_start=>'2026-09-01',p_month_end=>'2026-10-01',p_time_zone=>'America/New_York')),1,'month bounds use local midnight');
select is((select rows from public.read_budget_history_page(p_month_start=>'2026-09-01',p_month_end=>'2026-10-01')),
  '[]'::jsonb,'UTC October row excluded from September');
select throws_ok($$select public.read_budget_history_page(p_cursor_id=>pg_temp.key('tx-a'))$$,
  '22023','cursor requires both fields and a revision','incomplete cursor rejected');
select throws_ok($$select public.read_budget_history_page(p_window_start=>now())$$,
  '22023','invalid budget history range','unpaired dates rejected');
select throws_ok($$select public.read_budget_history_page(p_expected_revision=>5,p_search=>'absent')$$,
  'PGRST','{"code":"40001","message":"budget history revision changed","details":null,"hint":null}','stale revision rejected even if no rows match');

create temporary table pgtap_before_category_delete as select public.read_budget_history_revision() as revision;
delete from public.budget_categories where id=pg_temp.key('cat-a');
select is(public.read_budget_history_revision(),(select revision+2 from pgtap_before_category_delete),'category deletion and FK transaction update advance revision');
select ok(exists (select 1 from public.read_budget_history_page(p_search=>'uncategorized') page,
    lateral jsonb_array_elements(page.rows) row where row->>'id'=pg_temp.key('tx-a')::text),
  'deleted category searches as Uncategorized');
select throws_ok('select public.read_budget_history_months(6)','PGRST','{"code":"40001","message":"budget history revision changed","details":null,"hint":null}','stale month metadata rejected');
create temporary table pgtap_before_transaction_delete as select public.read_budget_history_revision() as revision;
delete from public.budget_transactions where id=pg_temp.key('tx-a');
select is(public.read_budget_history_revision(),(select revision+1 from pgtap_before_transaction_delete),'transaction delete advances revision');
create temporary table pgtap_before_cycle_delete as select public.read_budget_history_revision() as revision;
delete from public.budget_cycles where id=pg_temp.key('cycle-a');
select is(public.read_budget_history_revision(),(select revision+1 from pgtap_before_cycle_delete),'cycle delete advances revision');

select pg_temp.make_cycle('A','cycle-a','2026-11-01');
select pg_temp.make_cycle('A','older-a','2025-01-01');
select pg_temp.make_tx('old-active','A','cycle-a','2025-01-01','union fixture');
select pg_temp.make_tx('recent-other','A','older-a','2026-11-01','union fixture');
select pg_temp.make_tx('old-other','A','older-a','2026-10-31 23:59:59Z','union fixture');
select pg_temp.make_tx('end-other','A','older-a','2026-12-01','union fixture');
select is((select array_agg((item->>'id')::uuid order by ordinal) from public.read_budget_history_page(
  p_cycle_id=>pg_temp.key('cycle-a'),p_window_start=>'2026-11-01',p_window_end=>'2026-12-01')
  cross join lateral jsonb_array_elements(rows) with ordinality e(item,ordinal)),
  array[pg_temp.key('recent-other'),pg_temp.key('old-active')],
  'retained window is active cycle OR inclusive-start exclusive-end dates');

-- Owner transfer through a privileged maintenance operation must invalidate both owners.
create temporary table pgtap_before_owner_transfer as select public.read_budget_history_revision() as revision;
reset role;
update public.budget_transactions set user_id=pg_temp.key('B'),cycle_id=pg_temp.key('cycle-b') where id=pg_temp.key('old-other');
set local role authenticated;
select is(public.read_budget_history_revision(),(select revision+1 from pgtap_before_owner_transfer),'ownership transfer advances OLD.user_id');
select pg_temp.as_owner('B');
select is(public.read_budget_history_revision(),3::bigint,'ownership transfer advances NEW.user_id');
select pg_temp.as_owner('A');
-- The baseline FK permits cross-owner category IDs. The name join must still
-- constrain ownership, even if a maintenance/import path writes such a link.
select pg_temp.as_owner('B');
insert into public.budget_categories(id,user_id,cycle_id,bucket,name)
values(pg_temp.key('cat-b'),pg_temp.key('B'),pg_temp.key('cycle-b'),'needs','B private category name');
select pg_temp.as_owner('A');
-- Model a legacy cross-owner row that predates the owner-reference trigger.
reset role;
alter table public.budget_transactions disable trigger budget_history_transactions_owner_refs;
select pg_temp.make_tx('foreign-category','A','cycle-a','2025-03-01','private join test','cat-b');
alter table public.budget_transactions enable trigger budget_history_transactions_owner_refs;
set local role authenticated;
select pg_temp.as_owner('A');
select is((select rows from public.read_budget_history_page(p_search=>'B private category name')),
  '[]'::jsonb,'foreign category label cannot match a history row');
select is((select rows->0->>'id' from public.read_budget_history_rows(public.read_budget_history_revision(),
  array[pg_temp.key('foreign-category'),pg_temp.key('tx-b')])),pg_temp.key('foreign-category')::text,
  'ID lookup returns the matching owned record');
select is((select rows from public.read_budget_history_rows(public.read_budget_history_revision(),
  array[pg_temp.key('foreign-category')])),
  (select rows from public.read_budget_history_page(p_expected_revision=>public.read_budget_history_revision(),
    p_search=>'private join test')), 'ID lookup and history page return the same transaction JSON');
select is((select array_agg(key order by key) from public.read_budget_history_rows(public.read_budget_history_revision(),
  array[pg_temp.key('foreign-category')]) cross join lateral jsonb_object_keys(rows->0) as keys(key)),
  array['amount','bucket','category_id','created_at','cycle_id','debt_id','id','note','occurred_at','source','user_id','version'],
  'transaction JSON contains the mobile budget fields');
select pg_temp.seed_boundaries();

create temporary table history_pages as
with recursive pages as (
  select n, 1 as page_number, p.* from (values (0),(499),(500),(501),(1000)) counts(n)
  cross join lateral public.read_budget_history_page(p_page_size=>500,p_search=>'boundary/' || n || '/') p
  union all
  select old.n, old.page_number+1, p.* from pages old
  cross join lateral public.read_budget_history_page(p_expected_revision=>old.revision,
    p_cursor_occurred_at=>(old.next_cursor->>'occurred_at')::timestamptz,
    p_cursor_id=>(old.next_cursor->>'id')::uuid,p_page_size=>500,p_search=>'boundary/' || old.n || '/') p
  where old.has_more and old.page_number < 4
) select * from pages;
select results_eq($$select n,page_number,jsonb_array_length(rows),has_more,next_cursor is not null
  from history_pages order by n,page_number$$,
  $$values(0,1,0,false,false),(499,1,499,false,false),(500,1,500,false,false),
    (501,1,500,true,true),(501,2,1,false,false),(1000,1,500,true,true),(1000,2,500,false,false)$$,
  '0, 499, 500, 501 and 1000 rows have precise page size, continuation and final cursors');
select results_eq($$select n,(item->>'id')::uuid from history_pages
  cross join lateral jsonb_array_elements(rows) with ordinality e(item,ordinal) order by n,page_number,ordinal$$,
  $$select n,t.id from (values(499),(500),(501),(1000)) sizes(n)
    join public.budget_transactions t on t.user_id = pg_temp.key('A') and t.note = 'boundary/' || n || '/'
    order by n,t.occurred_at desc,t.id asc$$,
  'all IDs match the ledger order across timestamp ties and older timestamps');
select is((select count(distinct revision) from history_pages),1::bigint,'all pages have the same revision');
select is((select jsonb_array_length(rows) from public.read_budget_history_page(p_page_size=>2000)),500,'page size capped at 500');
select is((select months from public.read_budget_history_months(p_search=>'union fixture')),
  '["2026-12-01","2026-11-01","2025-01-01"]'::jsonb,'filtered month options include older pages');

create temporary table captured_revision as select public.read_budget_history_revision() as value;
update public.budget_cycles set payday_day=3 where id=pg_temp.key('cycle-a');
select throws_ok('select public.read_budget_history_page(p_expected_revision=>(select value from captured_revision))',
  'PGRST','{"code":"40001","message":"budget history revision changed","details":null,"hint":null}','cycle change invalidates setup before first page');
select throws_ok('select public.read_budget_history_rows((select value from captured_revision),array[]::uuid[])',
  'PGRST','{"code":"40001","message":"budget history revision changed","details":null,"hint":null}','stale ID lookup cannot confirm an empty result');
select throws_ok('select public.read_budget_history_setup((select value from captured_revision))',
  'PGRST','{"code":"40001","message":"budget history revision changed","details":null,"hint":null}','stale setup rejected');

insert into public.budget_categories(id,user_id,cycle_id,bucket,name)
values(pg_temp.key('new-cat'),pg_temp.key('A'),pg_temp.key('cycle-a'),'needs','old-search-label');
select pg_temp.as_owner('B');
select throws_ok($$insert into public.budget_transactions(id,user_id,cycle_id,category_id,bucket,amount,occurred_at)
  values(pg_temp.key('direct-foreign-category-tx'),pg_temp.key('B'),pg_temp.key('cycle-b'),pg_temp.key('new-cat'),'needs',1,now())$$,
  '23503','budget relation must reference a record owned by the same user','direct transaction writes reject foreign categories');
select throws_ok($$insert into public.budget_transactions(id,user_id,cycle_id,bucket,amount,occurred_at)
  values(pg_temp.key('direct-foreign-cycle-tx'),pg_temp.key('B'),pg_temp.key('cycle-a'),'needs',1,now())$$,
  '23503','budget relation must reference a record owned by the same user','direct transaction writes reject foreign cycles');
select throws_ok($$insert into public.budget_categories(id,user_id,cycle_id,bucket,name,parent_id)
  values(pg_temp.key('direct-foreign-parent'),pg_temp.key('B'),pg_temp.key('cycle-b'),'needs','Blocked',pg_temp.key('new-cat'))$$,
  '23503','budget relation must reference a record owned by the same user','direct category writes reject foreign parents');
select throws_ok($$insert into public.debts(id,user_id,name,total_amount,remaining_amount,monthly_payment,category_id)
  values(pg_temp.key('direct-foreign-debt'),pg_temp.key('B'),'Blocked',10,10,0,pg_temp.key('new-cat'))$$,
  '23503','budget relation must reference a record owned by the same user','direct debt writes reject foreign categories');
select throws_ok($$insert into public.recurring_expenses(id,user_id,name,amount,bucket,category_id)
  values(pg_temp.key('direct-foreign-recurring'),pg_temp.key('B'),'Blocked',1,'needs',pg_temp.key('new-cat'))$$,
  '23503','budget relation must reference a record owned by the same user','direct recurring writes reject foreign categories');
select throws_ok($$insert into public.spending_patterns(id,user_id,category_id,cycle_id)
  values(pg_temp.key('direct-foreign-pattern'),pg_temp.key('B'),pg_temp.key('new-cat'),pg_temp.key('cycle-b'))$$,
  '23503','budget relation must reference a record owned by the same user','direct pattern writes reject foreign categories');
select throws_ok($$insert into public.budget_transactions(id,user_id,cycle_id,bucket,amount,occurred_at)
  values(pg_temp.key('direct-infinite'),pg_temp.key('B'),pg_temp.key('cycle-b'),'needs','Infinity'::numeric,now())$$,
  '23514','transaction amount must be finite','direct transaction writes reject Infinity');
select throws_ok($$insert into public.budget_transactions(id,user_id,cycle_id,bucket,amount,occurred_at)
  values(pg_temp.key('direct-huge'),pg_temp.key('B'),pg_temp.key('cycle-b'),'needs',1e400,now())$$,
  '23514','transaction amount must be finite','direct transaction writes reject amounts outside binary64 range');
select pg_temp.make_tx('direct-safe','B','cycle-b','2026-03-01');
select throws_ok($$update public.budget_transactions set amount='NaN'::numeric where id=pg_temp.key('direct-safe')$$,
  '23514','transaction amount must be finite','direct transaction updates reject NaN');
select is((select amount from public.budget_transactions where id=pg_temp.key('direct-safe')),1.23::numeric,
  'failed direct update leaves the finite amount intact');
select pg_temp.as_owner('A');
update public.budget_transactions set category_id=pg_temp.key('new-cat') where id=pg_temp.key('old-active');
update captured_revision set value=public.read_budget_history_revision();
update public.budget_categories set name='new-search-label' where id=pg_temp.key('new-cat');
select throws_ok($$select public.read_budget_history_page(p_expected_revision=>(select value from captured_revision),
  p_search=>'old-search-label')$$,'PGRST','{"code":"40001","message":"budget history revision changed","details":null,"hint":null}','renaming a category invalidates search pagination');

-- Task 2 uses literal expected results from the independent mobile implementation.
select is((select total from public.read_budget_month_totals('2026-11-01',null,'boundary/1000/')),1000::numeric,
  'month subtotal includes the entire matching ledger past the page limit');
reset role;
insert into auth.users(id,email) values(pg_temp.key('C'),'history-c@example.invalid');
set local role authenticated;
select pg_temp.as_owner('C');
select is((pg_temp.insights('1Y')->'series'->>'maxValue')::numeric,1::numeric,'empty chart has a unit vertical scale');
select is(pg_temp.insights('6M')->'category_breakdown','[]'::jsonb,'no cycles and no history is an exact empty breakdown');
select pg_temp.seed_aggregate_history();

create temporary table examples as select range_key,pg_temp.insights(range_key) as result
  from unnest(array['1W','1M','6M','1Y']) range_key;
select results_eq($$select range_key,result->'series'->'values',(result->>'total_spent')::numeric,
  (result->>'spent_window_span_days')::int,result->>'date_range_label',result->>'average_label'
  from examples order by range_key$$,
  $$values ('1M','[8,0,20.14,15.845]'::jsonb,43.985,28,'Feb 9 - Mar 9','avg. per week'),
    ('1W','[2.345,0,0,0,3.125,4.875,5.5]',15.845,7,'Mar 2 - Mar 9','avg. per day'),
    ('1Y','[0,0,0,0,0,0,0,0,0,0,24.005000000000003,32.98]',56.985,365,'Apr - Mar','avg. per month'),
    ('6M','[0,0,0,0,24.005000000000003,32.98]',56.985,182,'Oct - Mar','avg. per month')$$,
  'all four chart windows match the mobile calculation including DST and sub-cent amounts');
select is((select result->'series'->'labels' from examples where range_key='1W'),
  '["Mon","Tue","Wed","Thu","Fri","Sat","Mon"]'::jsonb,'elapsed-day chart labels match the DST transition');
select is((select result->'series'->'labels' from examples where range_key='1M'),
  '["Feb 15","Feb 22","Mar 1","Mar 9"]'::jsonb,'weekly chart labels use elapsed days');
select results_eq($$select range_key,pg_temp.breakdown_amounts(result) from examples order by range_key$$,
  $$values ('1M','[[30.485,6],[15,2],[5.5,1]]'::jsonb),('1W','[[10.345,3],[5.5,1]]'),
    ('1Y','[[42.83,7],[32,4],[5.5,1]]'),('6M','[[42.83,7],[32,4],[5.5,1]]')$$,
  '1M breakdown has 30 elapsed days and sparse long-range breakdowns include all selected cycle members');
select is((select result->'category_breakdown'->0 from examples where range_key='1W'),
  jsonb_build_object('name',E'\tFood ','categoryId',pg_temp.key('new-food'),'icon','ShoppingCart','amount',10.345,
    'count',3,'percent',0.652887346165983,'colorIndex',1),
  'case/whitespace duplicates retain the newest name, ID, icon and original color position');
select is((select result->'category_breakdown'->1->>'categoryId' from examples where range_key='1W'),
  '__debt__','uncategorized debt has its own breakdown group');
select is((select (result->'series'->>'avgValue')::numeric from examples where range_key='1M'),
  10.99625::numeric,'chart average uses unrounded currency precision');
select is((select total from public.read_budget_month_totals('2026-03-01',null,'50%_test',null,'America/New_York')),
  32.98::numeric,'literal month filter uses New York month boundaries through the microsecond before midnight');
select is((select total from public.read_budget_month_totals('2026-03-01',null,'foOd','wants','America/New_York')),
  16.009999999999998::numeric,'month totals match the ordered mobile reduction, category search and bucket predicate');
select is((select count from public.read_budget_month_totals('2026-03-01',null,'50__test')),
  0::bigint,'month search underscore is literal');
select throws_ok($$select public.read_budget_month_totals('2026-03-08')$$,'22023',null,'month requires its first date');

select pg_temp.make_cycle('C',d::date::text,d::date)
  from generate_series(timestamp '2025-04-01','2026-02-01',interval '1 month') d;
select is(pg_temp.insights('6M')->'series'->'values','[0,0,0,0,0,42.355]'::jsonb,
  'six cycles chart uses assigned cycle including the 2024 transaction');
select is(pg_temp.insights('6M')->'series'->'labels','["Sep","Oct","Nov","Dec","Jan","Feb"]'::jsonb,
  'cycle labels match UTC parsing of SQL dates before local formatting');
select is(pg_temp.insights('6M')->>'spent_window_span_days','179','cycle span uses inclusive local dates and nearest day');
select is(pg_temp.insights('6M')->>'average_label','avg. per cycle','dense six-month series uses per-cycle average');
select is(pg_temp.insights('1Y')->'series',(select result->'series' from examples where range_key='1Y'),
  'annual chart remains a calendar chart with more than twelve cycles');
select is(pg_temp.breakdown_amounts(pg_temp.insights('1Y')),'[[28.354999999999997,4],[14,2]]'::jsonb,
  'annual breakdown uses the latest twelve cycles despite different calendar chart membership');
select is(pg_temp.breakdown_amounts(pg_temp.insights('6M')),'[[28.354999999999997,4],[14,2]]'::jsonb,
  'six-month breakdown uses the latest six cycles');
select is('₵'||to_char((pg_temp.insights('6M')->'category_breakdown'->0->>'amount')::numeric,'FM9990.00'),
  '₵28.35','formatted category amount rounds to the same cent as the mobile formatCurrency result');

select is((select (cycles->0->>'total')::numeric from public.read_budget_cycle_totals(
  array[pg_temp.key('active'),pg_temp.key('historic')])),37.975::numeric,'historical cycle includes newer-date rows');
select is((select cycles->1->'buckets' from public.read_budget_cycle_totals(array[pg_temp.key('historic'),pg_temp.key('active')])),
  '{"needs":0,"wants":28.354999999999997,"savings":14}'::jsonb,'active cycle bucket totals ignore transaction dates');
select is((select cycles->0->'categories' from public.read_budget_cycle_totals(array[pg_temp.key('active')])),
  jsonb_build_array(jsonb_build_object('bucket','savings','category_id',null,'amount',14,'count',2),
    jsonb_build_object('bucket','wants','category_id',pg_temp.key('new-food'),'amount',28.354999999999997,'count',4)),
  'cycle groups include uncategorized and bucket-specific category totals');
select is((select cycles->0->>'total' from public.read_budget_cycle_totals(array[pg_temp.key('2026-02-01')])),
  '0','requested empty cycle returns exact zero');
select is((select cycles from public.read_budget_cycle_totals(array[]::uuid[])),'[]'::jsonb,'empty cycle scope is explicit');
select throws_ok($$select public.read_budget_cycle_totals(array[pg_temp.key('cycle-a')])$$,'22023',null,
  'foreign cycle IDs cannot produce a successful zero total');
select throws_ok($$select public.read_budget_cycle_totals(array[]::uuid[],0)$$,'PGRST',null,'stale empty cycle total rejected');
select throws_ok($$select public.read_budget_month_totals('2001-01-01',0)$$,'PGRST',null,'stale empty month total rejected');
select throws_ok($$select public.read_budget_insights('1W','auto',0)$$,'PGRST',null,'stale insights rejected');
select throws_ok($$select public.read_budget_insights('3M')$$,'22023',null,'unknown insights range rejected');
select throws_ok($$select public.read_budget_insights('1Y','cycle')$$,'22023',null,'invalid granularity rejected');
select is((select revision from public.read_budget_insights('1W')),public.read_budget_history_revision(),
  'insights response includes the checked revision');
select ok((select revision from public.read_budget_month_totals('2026-03-01'))=public.read_budget_history_revision()
  and (select revision from public.read_budget_cycle_totals(array[pg_temp.key('active')]))=public.read_budget_history_revision(),
  'cycle and month totals return the current owner revision');

-- Midnight itself repeats in Havana. Both occurrences belong to November;
-- the first lies before PostgreSQL's default conversion of the wall timestamp.
select pg_temp.make_tx('fold','C','active','2026-11-01 04:15Z','Havana fold');
select is((select total from public.read_budget_month_totals('2026-11-01',null,'Havana fold',null,'America/Havana')),
  1.23::numeric,'month includes the first occurrence of repeated midnight');
select is((select jsonb_array_length(rows) from public.read_budget_history_page(p_search=>'Havana fold',
  p_month_start=>'2026-11-01',p_month_end=>'2026-12-01',p_time_zone=>'America/Havana')),
  1,'same repeated hour is present on the matching page');
select is((select series->'values'->6 from public.read_budget_insights('1W','day',null,'America/Havana','2026-11-01 18:00Z')),
  '1.23'::jsonb,'day chart uses the earlier occurrence at repeated anchor midnight');

-- The legacy single-column cycle FK permits an owner with transactions and no
-- visible cycles. Its fallback breakdown uses 180/365 elapsed days.
reset role;
insert into auth.users(id,email) values(pg_temp.key('D'),'history-d@example.invalid');
-- Model previously accepted foreign cycle IDs. Current writes reject these.
alter table public.budget_transactions disable trigger budget_history_transactions_owner_refs;
select pg_temp.make_tx('fallback-earlier','D','active','2025-03-10 04:00Z');
select pg_temp.make_tx('fallback-recent','D','active','2025-09-11 04:00Z');
select pg_temp.make_tx('fallback-excluded','D','active','2025-03-10 03:59:59.999999Z');
alter table public.budget_transactions enable trigger budget_history_transactions_owner_refs;
set local role authenticated;
select pg_temp.as_owner('D');
select is(pg_temp.breakdown_amounts(pg_temp.insights('1Y')),'[[2.46,2]]'::jsonb,
  'cycle-less annual breakdown includes exactly the 365-day elapsed window');
select is(pg_temp.breakdown_amounts(pg_temp.insights('6M')),'[[1.23,1]]'::jsonb,
  'cycle-less six-month breakdown includes exactly the 180-day elapsed window');
select pg_temp.as_owner('C');

-- Exercise all commands through the authenticated user RPC and through existing
-- direct writers. After a lost reply the original stored receipt remains authoritative.
create temporary table receipt_examples (label text primary key,receipt jsonb);
insert into receipt_examples values ('create',pg_temp.mutate('create-intent','transaction','create','mutable',
  jsonb_build_object('id',pg_temp.key('mutable'),'user_id',pg_temp.key('C'),'cycle_id',pg_temp.key('active'),
    'bucket','wants','amount',12.34,'note','original')));
select is((select receipt from receipt_examples where label='create'),
  jsonb_build_object('intent_uuid',pg_temp.key('create-intent'),'outcome','applied','record_id',pg_temp.key('mutable'),
    'revision',public.read_budget_history_revision()),'first create returns immutable transaction identity and final revision');
select is((select amount from public.budget_transactions where id=pg_temp.key('mutable')),12.34::numeric,'create writes ledger row');
update public.budget_transactions set amount=23.45 where id=pg_temp.key('mutable');
select is(pg_temp.mutate('create-intent','transaction','create','mutable',
  jsonb_build_object('user_id',pg_temp.key('C'),'id',pg_temp.key('mutable'),'note','original','bucket','wants',
    'cycle_id',pg_temp.key('active'),'amount',12.340)),
  (select receipt from receipt_examples where label='create'),'replay after another device edit returns original receipt');
select is((select amount from public.budget_transactions where id=pg_temp.key('mutable')),23.45::numeric,
  'lost-response retry preserves later edit');
select throws_ok($$select pg_temp.mutate('create-intent','transaction','create','mutable','{"amount":99}')$$,
  '22023','budget mutation intent conflict','changed payload cannot reuse an intent');
select throws_ok($$select pg_temp.mutate('create-intent','transaction','delete','mutable')$$,'22023',null,
  'an existing intent cannot change operation');
select is((select to_jsonb(r) from public.read_budget_mutation_receipt(pg_temp.key('create-intent')) r),
  (select receipt from receipt_examples where label='create'),'receipt can be recovered without replaying a mutation');
select is(pg_temp.mutate('d5-upsert','transaction','create','mutable',jsonb_build_object('cycle_id',pg_temp.key('active'),
  'bucket','needs','amount',8.75))->>'outcome','applied','D5 deterministic ID supports a fresh create/upsert intent');
select results_eq($$select amount,bucket,note from public.budget_transactions where id=pg_temp.key('mutable')$$,
  $$select 8.75::numeric,'needs'::text,'original'::text$$,'upsert updates sent fields and preserves omitted fields');
insert into receipt_examples values ('edit',pg_temp.mutate('edit-intent','transaction','update','mutable',
  jsonb_build_object('category_id',pg_temp.key('new-food'),'note',null,'amount',13.125)));
select is((select receipt->>'outcome' from receipt_examples where label='edit'),'applied','partial transaction edit acknowledged');
select results_eq($$select note,amount,category_id from public.budget_transactions where id=pg_temp.key('mutable')$$,
  $$select null::text,13.125,pg_temp.key('new-food')$$,'explicit null clears field and sub-cent amount survives edit');
insert into receipt_examples values ('delete',pg_temp.mutate('delete-intent','transaction','delete','mutable'));
select is((select receipt->>'outcome' from receipt_examples where label='delete'),'applied','transaction delete acknowledged');
select is(pg_temp.mutate('delete-intent','transaction','delete','mutable'),
  (select receipt from receipt_examples where label='delete'),'delete replay is idempotent');
select is(pg_temp.mutate('missing','transaction','update','mutable','{"amount":42}')->>'outcome','not_found',
  'absent update records a non-success receipt');
-- A second device can delete both the transaction and its category while an
-- ordinary edit still contains the original category ID in its queued payload.
insert into public.budget_categories(id,user_id,cycle_id,bucket,name)
  values(pg_temp.key('deleted-edit-category'),pg_temp.key('C'),pg_temp.key('active'),'needs','Deleted edit category');
select pg_temp.make_tx('deleted-edit-row','C','active','2026-03-11','queued edit','deleted-edit-category');
delete from public.budget_transactions where id=pg_temp.key('deleted-edit-row');
delete from public.budget_categories where id=pg_temp.key('deleted-edit-category');
insert into receipt_examples values ('missing-with-deleted-category',pg_temp.mutate(
  'missing-with-deleted-category','transaction','update','deleted-edit-row',
  jsonb_build_object('category_id',pg_temp.key('deleted-edit-category'),'amount',42)));
select is((select receipt->>'outcome' from receipt_examples where label='missing-with-deleted-category'),
  'not_found','deleted transaction edit records not_found even if its category was deleted');
select is(pg_temp.mutate('missing-with-deleted-category','transaction','update','deleted-edit-row',
  jsonb_build_object('category_id',pg_temp.key('deleted-edit-category'),'amount',42)),
  (select receipt from receipt_examples where label='missing-with-deleted-category'),
  'deleted transaction edit replays its immutable not_found receipt');
select is(pg_temp.mutate('missing-delete','transaction','delete','mutable')->>'outcome','not_found','absent delete is not success');
select is((select count(*) from public.budget_transactions where id=pg_temp.key('mutable')),0::bigint,'deleted row stays absent');

-- A queued category edit may likewise refer to a deleted parent category.
insert into public.budget_categories(id,user_id,cycle_id,bucket,name) values
  (pg_temp.key('deleted-category-parent'),pg_temp.key('C'),pg_temp.key('active'),'needs','Deleted parent'),
  (pg_temp.key('deleted-category-target'),pg_temp.key('C'),pg_temp.key('active'),'needs','Deleted target');
delete from public.budget_categories where id=pg_temp.key('deleted-category-target');
delete from public.budget_categories where id=pg_temp.key('deleted-category-parent');
insert into receipt_examples values ('missing-category-with-deleted-parent',pg_temp.mutate(
  'missing-category-with-deleted-parent','category','update','deleted-category-target',
  jsonb_build_object('parent_id',pg_temp.key('deleted-category-parent'),'name','Queued edit')));
select is((select receipt->>'outcome' from receipt_examples where label='missing-category-with-deleted-parent'),
  'not_found','deleted category edit records not_found even if its parent was deleted');
select is(pg_temp.mutate('missing-category-with-deleted-parent','category','update','deleted-category-target',
  jsonb_build_object('parent_id',pg_temp.key('deleted-category-parent'),'name','Queued edit')),
  (select receipt from receipt_examples where label='missing-category-with-deleted-parent'),
  'deleted category edit replays its immutable not_found receipt');

select is(pg_temp.mutate('cc','category','create','mut-cat',jsonb_build_object('cycle_id',pg_temp.key('active'),
  'bucket','wants','name','Original','limit_amount',50))->>'outcome','applied','category create acknowledged');
select throws_ok($$select pg_temp.mutate('existing-category-deleted-parent','category','update','mut-cat',
  jsonb_build_object('parent_id',pg_temp.key('deleted-category-parent')))$$,
  '22023','unknown budget category','existing category edit still rejects a deleted parent');
select is(pg_temp.mutate('cu','category','update','mut-cat','{"name":"Renamed","is_archived":true}')->>'outcome',
  'applied','category update acknowledged');
select is((select name from public.budget_categories where id=pg_temp.key('mut-cat')),'Renamed','category rename persisted');
select pg_temp.make_tx('linked','C','active','2026-03-11','attached','mut-cat','wants');
insert into receipt_examples values ('category-delete',pg_temp.mutate('cd','category','delete','mut-cat'));
select ok((select category_id is null from public.budget_transactions where id=pg_temp.key('linked')) and
  (select receipt->>'revision' from receipt_examples where label='category-delete')=public.read_budget_history_revision()::text,
  'category delete receipt includes the FK nulling revision');
select is(pg_temp.mutate('cd','category','delete','mut-cat'),(select receipt from receipt_examples where label='category-delete'),
  'category deletion replay preserves the original receipt');
select throws_ok($$select pg_temp.mutate('bad-owner','transaction','delete','unused',
  jsonb_build_object('user_id',pg_temp.key('B')))$$,'22023',null,'matching payload identity required');
select throws_ok($$select pg_temp.mutate('bad-cycle','transaction','create','unused',
  jsonb_build_object('cycle_id',pg_temp.key('cycle-b'),'bucket','needs','amount',1))$$,'22023',null,
  'owned transaction cannot be linked to another owner cycle');
select throws_ok($$select pg_temp.mutate('bad-category','transaction','update','linked',
  jsonb_build_object('category_id',pg_temp.key('cat-b')))$$,'22023',null,'cross-owner category refused on edit');
select throws_ok($$select pg_temp.mutate('bad-input','transaction','update','linked','{"sms_import_role":"fee"}')$$,
  '22023',null,'SMS linkage is outside the mutable payload');
select throws_ok($$select pg_temp.mutate('bad-amount','transaction','update','linked','{"amount":-1}')$$,
  '23514',null,'failed ledger constraint aborts the command');
select is((select count(*) from public.read_budget_mutation_receipt(pg_temp.key('bad-amount'))),0::bigint,
  'failed mutation leaves no receipt');
select pg_temp.as_owner('B');
select is((select count(*) from public.read_budget_mutation_receipt(pg_temp.key('create-intent'))),0::bigint,
  'other owner cannot retrieve an existing receipt');
select is(pg_temp.mutate('create-intent','transaction','delete','linked')->>'outcome','not_found',
  'same UUID is independent per owner and foreign deletion affects zero rows');
select pg_temp.as_owner('C');
select is((select count(*) from public.budget_transactions where id=pg_temp.key('linked')),1::bigint,'foreign delete leaves ledger unchanged');
select ok(not has_table_privilege(current_user,'public.budget_mutation_receipts','insert,update,delete,truncate'),
  'authenticated lacks direct receipt writes');
select ok((select bool_and(request_payload is null and octet_length(payload_hash)=32) from public.budget_mutation_receipts),
  'receipts store a SHA-256 fingerprint without retaining the financial payload');

reset role;
-- Existing mobile delete removes the selected row only; both log FKs are ON DELETE SET NULL.
insert into public.sms_import_logs(id,user_id,provider,dedupe_key,parse_status,terminal_outcome)
values(pg_temp.key('sms-log'),pg_temp.key('C'),'mtn_momo','fixture:receipt','pending',null);
insert into public.budget_transactions(id,user_id,cycle_id,bucket,amount,sms_import_log_id,sms_import_group_id,sms_import_role)
select pg_temp.key(role),pg_temp.key('C'),pg_temp.key('active'),'needs',1,pg_temp.key('sms-log'),pg_temp.key('sms-group'),role
from (values ('principal'),('fee')) v(role);
update public.sms_import_logs set parse_status='parsed',terminal_outcome='added',
  budget_transaction_id=pg_temp.key('principal'),fee_transaction_id=pg_temp.key('fee')
where id=pg_temp.key('sms-log');
set local role authenticated;
select is(pg_temp.mutate('sms-delete','transaction','delete','principal')->>'outcome','applied','linked SMS delete records receipt');
select ok((select budget_transaction_id is null and fee_transaction_id=pg_temp.key('fee') and
  parse_status='deleted' and terminal_outcome='added'
  from public.sms_import_logs where id=pg_temp.key('sms-log')) and
  (select count(*)=1 from public.budget_transactions where sms_import_group_id=pg_temp.key('sms-group')),
  'linked deletion clears principal FK and retains fee sibling and import log');

reset role;
-- Seed deliberately mixed-owner rows and nonfinite amounts to model legacy
-- state created before these integrity triggers existed.
alter table public.budget_categories disable trigger budget_history_categories_owner_refs;
alter table public.budget_transactions disable trigger budget_history_transactions_owner_refs;
alter table public.budget_transactions disable trigger budget_history_transaction_amount_finite;
alter table public.debts disable trigger budget_history_debts_owner_refs;
alter table public.recurring_expenses disable trigger budget_history_recurring_owner_refs;
alter table public.spending_patterns disable trigger budget_history_patterns_owner_refs;
select pg_temp.seed_legacy_dependents();
alter table public.spending_patterns enable trigger budget_history_patterns_owner_refs;
alter table public.recurring_expenses enable trigger budget_history_recurring_owner_refs;
alter table public.debts enable trigger budget_history_debts_owner_refs;
alter table public.budget_transactions enable trigger budget_history_transaction_amount_finite;
alter table public.budget_transactions enable trigger budget_history_transactions_owner_refs;
alter table public.budget_categories enable trigger budget_history_categories_owner_refs;
set local role authenticated;
select pg_temp.as_owner('F');
select is((select cycles->0 from public.read_budget_cycle_totals(array[pg_temp.key('cycle-f')])),
  jsonb_build_object('cycle_id',pg_temp.key('cycle-f'),'total',6.25,'count',4,
    'buckets',jsonb_build_object('needs',6.25,'wants',0,'savings',0),
    'categories',jsonb_build_array(jsonb_build_object('bucket','needs','category_id',pg_temp.key('mixed-tx'),'amount',6.25,'count',4)),
    'exact_total','NaN'),
  'legacy nonfinite amounts contribute zero to cycle, bucket and category, and source category ID survives');
select results_eq($$select total,count from public.read_budget_month_totals('2026-03-01',null,'uncategorized')$$,
  $$select 6.25::numeric,4::bigint$$,'legacy nonfinite amounts contribute zero in the full matching month');
select is(pg_temp.insights('1W')->'series','{"labels":["Mon","Tue","Wed","Thu","Fri","Sat","Mon"],
  "values":[0,0,0,0,0,0,6.25],"avgValue":0.8928571428571429,"maxValue":6.25}'::jsonb,
  'legacy nonfinite values cannot contaminate chart values, average or maximum');
select is(pg_temp.insights('1W')->'category_breakdown'->0,jsonb_build_object('name','Uncategorized',
  'categoryId',pg_temp.key('mixed-tx'),'icon',null,'amount',6.25,'count',4,'percent',1,'colorIndex',0),
  'Insights keeps owned transaction category ID, hides the foreign label/icon, and counts zero-valued rows');
select throws_ok($$select pg_temp.mutate('infinite-new','transaction','create','unused',
  jsonb_build_object('cycle_id',pg_temp.key('cycle-f'),'amount','Infinity','bucket','needs'))$$,
  '22023','transaction amount must be finite','create rejects Infinity');
select throws_ok($$select pg_temp.mutate('nan-update','transaction','update','legacy-3','{"amount":"NaN"}')$$,
  '22023','transaction amount must be finite','update rejects NaN');
select throws_ok($$select pg_temp.mutate('overflow-update','transaction','update','legacy-3','{"amount":1e400}')$$,
  '22023','transaction amount must be finite','update rejects amounts exceeding binary64 range');
select is((select count(*) from public.budget_mutation_receipts),0::bigint,'failed nonfinite writes leave no receipts');
select is((select amount from public.budget_transactions where id=pg_temp.key('legacy-3')),6.25::numeric,
  'rejected edit keeps original finite amount');
select pg_temp.make_cycle('F','finite-cycle','2026-02-01');
insert into public.budget_transactions(id,user_id,cycle_id,bucket,occurred_at,amount,note)
  values(pg_temp.key('finite-max'),pg_temp.key('F'),pg_temp.key('finite-cycle'),'needs','2026-03-09 10:00Z',
    1.7976931348623157e308,'finite-max');
select is((select (cycles->0->>'total')::numeric from public.read_budget_cycle_totals(array[pg_temp.key('finite-cycle')])),
  1.7976931348623157e308::numeric,'largest finite binary64 amount remains aggregatable');
select is((select total from public.read_budget_month_totals('2026-03-01',null,'finite-max')),
  1.7976931348623157e308::numeric,'largest finite amount survives monthly aggregation');
select is((pg_temp.insights('1W')->>'total_spent')::numeric,1.7976931348623157e308::numeric,
  'largest finite amount survives Insights aggregation');
insert into public.budget_transactions(id,user_id,cycle_id,bucket,occurred_at,amount,note) values
  (pg_temp.key('overflow-a'),pg_temp.key('F'),pg_temp.key('cycle-f'),'needs','2026-03-09 13:00Z',1e308,'overflow'),
  (pg_temp.key('overflow-b'),pg_temp.key('F'),pg_temp.key('cycle-f'),'needs','2026-03-09 14:00Z',1e308,'overflow');
select throws_ok($$select public.read_budget_cycle_totals(array[pg_temp.key('cycle-f')])$$,
  '22003','budget aggregate exceeds the finite client number range','cycle totals reject binary64 sum overflow');
select throws_ok($$select public.read_budget_month_totals('2026-03-01',null,'overflow')$$,
  '22003','budget aggregate exceeds the finite client number range','month totals reject binary64 sum overflow');
select throws_ok($$select pg_temp.insights('1W')$$,
  '22003','budget aggregate exceeds the finite client number range','Insights rejects binary64 chart/category overflow');

select pg_temp.as_owner('E');
create temporary table protected_revision as select public.read_budget_history_revision() as value;
select throws_ok($$select pg_temp.mutate('mixed-tree','category','delete','mixed-tree')$$,
  '23503','category deletion would affect another owner','mixed-owner grandchild aborts the entire delete cascade');
select throws_ok($$select pg_temp.mutate('mixed-tx','category','delete','mixed-tx')$$,
  '23503','category deletion would affect another owner','hidden foreign transaction blocks category deletion');
select throws_ok($$select pg_temp.mutate('mixed-debt','category','delete','mixed-debt')$$,
  '23503','category deletion would affect another owner','hidden foreign debt blocks category deletion');
select throws_ok($$select pg_temp.mutate('mixed-recurring','category','delete','mixed-recurring')$$,
  '23503','category deletion would affect another owner','hidden foreign recurring expense blocks category deletion');
select throws_ok($$select pg_temp.mutate('mixed-pattern','category','delete','mixed-pattern')$$,
  '23503','category deletion would affect another owner','hidden foreign spending pattern blocks category deletion');
select ok((select count(*)=0 from public.budget_mutation_receipts) and
  (select count(*)=2 from public.budget_categories where id in (pg_temp.key('mixed-tree'),pg_temp.key('mixed-branch'))) and
  public.read_budget_history_revision()=(select value from protected_revision),
  'failed dependent deletes retain owned root and branch, revision and empty receipt state');
select throws_ok($$delete from public.budget_cycles where id=pg_temp.key('cycle-e')$$,
  '23503','cycle deletion would affect another owner','legacy foreign cycle reference blocks destructive cascade');
select ok((select count(*)=1 from public.budget_cycles where id=pg_temp.key('cycle-e')) and
  public.read_budget_history_revision()=(select value from protected_revision),
  'rejected cycle deletion preserves the owned cycle and revision');
select throws_ok($$delete from public.budget_cycles where id=pg_temp.key('cache-cycle')$$,
  '23503','cycle deletion would affect another owner','legacy foreign AI cache reference blocks SET NULL');
select is(pg_temp.mutate('clean-cascade','category','delete','clean-tree')->>'outcome','applied',
  'same-owner tree can still be deleted through the receipt RPC');
select ok((select count(*)=0 from public.budget_categories where id in(pg_temp.key('clean-child'),pg_temp.key('clean-tree')))
  and (select category_id is null from public.budget_transactions where id=pg_temp.key('clean-linked')),
  'successful same-owner cascade deletes descendants and clears linked transaction');
select is(pg_temp.mutate('clean-category-set-null','category','delete','clean-foreign-cycle-cat')->>'outcome',
  'applied','same-owner category deletion permits FK SET NULL with an unrelated legacy foreign cycle reference');
select ok((select category_id is null and cycle_id=pg_temp.key('cycle-f')
  from public.budget_transactions where id=pg_temp.key('clean-foreign-cycle-tx')),
  'category set-null repairs only its field and preserves the legacy foreign cycle');
select pg_temp.as_owner('F');
select is((select count(*) from public.budget_transactions where id=pg_temp.key('legacy-cycle-ref')),1::bigint,
  'rejected cycle deletion preserves the foreign transaction');
select is((select count(*) from public.ai_analysis_cache where id=pg_temp.key('foreign-ai-cache')),1::bigint,
  'rejected cycle deletion preserves the foreign AI cache row');
select ok((select parent_id=pg_temp.key('mixed-branch') from public.budget_categories where id=pg_temp.key('foreign-child'))
  and (select count(*)=4 from public.budget_transactions where category_id=pg_temp.key('mixed-tx')),
  'foreign descendant and foreign transaction links survive rejected deletes');
select ok((select not has_function_privilege('authenticated',p.oid,'execute') and
  not has_function_privilege('anon',p.oid,'execute') and p.prosecdef
  from pg_proc p where p.oid='budget_history_private.guard_budget_parent_delete()'::regprocedure),
  'private read-and-lock guard is executable only by the database trigger');
select ok((select not has_function_privilege('authenticated',p.oid,'execute') and
  not has_function_privilege('anon',p.oid,'execute') and p.prosecdef
  from pg_proc p where p.oid='budget_history_private.validate_reference_owners()'::regprocedure),
  'owner reference validator cannot be called directly by clients');

select ok((select count(*)=5 and bool_and(not prosecdef and has_function_privilege(current_user,p.oid,'execute')
  and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute'))
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in
  ('read_budget_month_totals','read_budget_cycle_totals','read_budget_insights','apply_budget_mutation','read_budget_mutation_receipt')),
  'all five RPCs are invokers and grant execute only to authenticated clients');
select ok((select p.prosecdef and has_function_privilege('authenticated',p.oid,'execute')
  and not has_function_privilege('anon',p.oid,'execute')
  and not has_function_privilege('service_role',p.oid,'execute')
  from pg_proc p where p.oid='public.insert_budget_rollover_deposit(bigint,bigint,uuid,uuid,numeric,numeric,text,timestamptz,timestamptz)'::regprocedure),
  'rollover writer is a narrowly granted definer RPC');
set local role anon;
select ok(not has_schema_privilege(current_user,'budget_history_private','usage') and
  not has_table_privilege(current_user,'public.budget_mutation_receipts','select,insert,update,delete'),
  'anonymous role cannot read receipts or submit private commands');

reset role;
create temp table retryable_raise as select
  -- The last branch rejects any ERRCODE that is not one plain literal: it could build any code.
  $re$(errcode\s*:?=\s*|raise\s+((exception|sqlstate)\s+)*)'?(40001|40P01|serialization_failure|deadlock_detected)|errcode\s*:?=(?!\s*'[^']*'\s*[;,])$re$ as pattern;
select ok((select bool_and(sample ~* pattern) from retryable_raise, unnest(array[
    $s$errcode = '40001'$s$, $s$errcode='40P01'$s$, $s$errcode := 'serialization_failure'$s$,
    $s$raise sqlstate '40001'$s$, 'raise serialization_failure', $s$raise exception sqlstate '40P01'$s$,
    'raise exception using errcode = v_code',
    $s$raise exception using errcode = '40' || '001';$s$]) sample),
  'the retryable-raise pattern catches each spelling');
select ok((select bool_and(sample !~* pattern) from retryable_raise, unnest(array[
    $s$using errcode = '42501';$s$, $s$using errcode = '22023', detail = 'x';$s$,
    $s$raise sqlstate 'PGRST' using message = '{"code":"40001"}'$s$]) sample),
  'the pattern accepts literal codes and the PGRST envelope');
select is((select count(*)::int from pg_proc, retryable_raise where prosrc ~* pattern), 0,
  'no function raises a SQLSTATE that PostgREST retries forever');
-- PostgREST takes the HTTP status from DETAIL, which throws_ok cannot read.
select is(
  (select string_agg(format('%s %s %s', p.proname,
      regexp_count(p.prosrc, $re$raise sqlstate 'PGRST'$re$),
      -- One whole statement per match, so each raise is checked against its own DETAIL.
      regexp_count(p.prosrc, $re$raise sqlstate 'PGRST' using\s+message = '[^']*',\s+detail = '\{"status":409,"headers":\{\}\}';$re$)), ', ' order by p.proname)
    from pg_proc p where p.prosrc like '%raise sqlstate ''PGRST''%'),
  'insert_budget_rollover_deposit 4 4, read_budget_history_revision 1 1',
  'every revision conflict answers HTTP 409');
select * from finish();
rollback;
