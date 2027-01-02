begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_temp;
select plan(14);

-- A went from varying pay back to fixed pay with 400 left. B is a stranger.
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-000000009901','kept-a@example.invalid'),
  ('00000000-0000-0000-0000-000000009902','kept-b@example.invalid');
insert into public.profiles(id) values
  ('00000000-0000-0000-0000-000000009901'), ('00000000-0000-0000-0000-000000009902') on conflict (id) do nothing;
update public.profiles set work_type='contract', income_pattern='variable', monthly_budget_target=1500
  where id='00000000-0000-0000-0000-000000009901';
create temp table today(value date) on commit drop;
insert into today values (timezone('Africa/Accra', now())::date);
insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
select '00000000-0000-0000-0000-000000009911'::uuid,'00000000-0000-0000-0000-000000009901'::uuid,value-65,value-36,1,.5,.3,.2 from today
union all select '00000000-0000-0000-0000-000000009912','00000000-0000-0000-0000-000000009901',value-35,value-6,1,.5,.3,.2 from today;
insert into public.income_payments(id,user_id,received_on,amount_received)
select gen_random_uuid(),'00000000-0000-0000-0000-000000009901',value-60,900 from today;
insert into public.budget_transactions(user_id,cycle_id,bucket,amount,occurred_at)
select '00000000-0000-0000-0000-000000009901','00000000-0000-0000-0000-000000009911','needs',500,(value-50)::timestamp from today;
insert into public.vault_deposits(user_id,source,amount) values ('00000000-0000-0000-0000-000000009901','initial',1000);

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009901',true);
select throws_ok($$select public.move_kept_money('00000000-0000-0000-0000-000000009912',400)$$, '22023',
  'this month has no kept money to move', 'nothing moves while it is the latest month');
select throws_ok($$select public.move_kept_money('00000000-0000-0000-0000-000000009911',400)$$, '22023',
  'this month has no kept money to move', 'or while the next month still needs the money');

reset role;
update public.profiles set income_pattern='fixed' where id='00000000-0000-0000-0000-000000009901';
insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
select '00000000-0000-0000-0000-000000009913','00000000-0000-0000-0000-000000009901',value-5,value+24,1,.5,.3,.2 from today;
set local role authenticated;
select throws_ok($$select public.move_kept_money('00000000-0000-0000-0000-000000009912',399)$$, '22023',
  'the kept amount has changed', 'an out-of-date amount is refused');
select throws_ok($$select public.move_kept_money('00000000-0000-0000-0000-000000009912',null)$$, '22023',
  'the kept amount has changed', 'and so is a missing one');
select throws_ok($$select public.move_kept_money('00000000-0000-0000-0000-000000009913',400)$$, '22023',
  'this month has no kept money to move', 'a fixed-pay month has nothing to move');

create temp table moved on commit drop as select public.move_kept_money('00000000-0000-0000-0000-000000009912',400) as row;
select is((select (row->>'amount')::numeric from moved), 400::numeric, 'the money moves to Savings');
select is(public.move_kept_money('00000000-0000-0000-0000-000000009912',400), (select row from moved), 'a second phone gets the same entry');
select is((select sum(amount) from public.vault_deposits where user_id=auth.uid()), 1400::numeric, 'and the money is counted once');
select is((select amount from public.vault_deposits where user_id=auth.uid() and source='initial'), 1000::numeric, 'the starting balance is left alone');
select ok((select deposited_at <= now() from public.vault_deposits where user_id=auth.uid() and source='cycle_rollover'), 'it is never dated in the future');
select is((select count(*) from public.read_cycle_rollovers()), 0::bigint, 'it is not listed as something the app did by itself');

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009902',true);
select throws_ok($$select public.move_kept_money('00000000-0000-0000-0000-000000009912',400)$$, '22023',
  'unknown budget month', 'nobody else can use the month');
reset role;
set local role anon;
select throws_ok($$select public.move_kept_money('00000000-0000-0000-0000-000000009912',400)$$, '42501', null, 'signed-out callers are refused');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009901',true);
select lives_ok($$select public.advance_due_budget_cycles(auth.uid())$$, 'closing months still works with the entry in place');

select * from finish();
rollback;
