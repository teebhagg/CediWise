begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_temp;
select no_plan();

create temp table rollover_today(value date) on commit drop;
insert into rollover_today values (timezone('Africa/Accra', now())::date);
grant select on rollover_today to anon, authenticated;

insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-000000009601','cycle-auto-a@example.invalid'),
  ('00000000-0000-0000-0000-000000009602','cycle-auto-b@example.invalid'),
  ('00000000-0000-0000-0000-000000009603','cycle-auto-c@example.invalid');

insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
select '00000000-0000-0000-0000-000000009611','00000000-0000-0000-0000-000000009601',value-15,value-2,1,.5,.3,.2
from rollover_today;
insert into public.income_sources(id,user_id,name,type,amount,apply_deductions)
values ('00000000-0000-0000-0000-000000009621','00000000-0000-0000-0000-000000009601','Monthly income','primary',1000,false);
insert into public.budget_categories(id,user_id,cycle_id,bucket,name,is_custom,sort_order)
values ('00000000-0000-0000-0000-000000009631','00000000-0000-0000-0000-000000009601',
  '00000000-0000-0000-0000-000000009611','needs','Parent',true,1);
insert into public.budget_categories(id,user_id,cycle_id,bucket,name,is_custom,parent_id,sort_order)
values ('00000000-0000-0000-0000-000000009632','00000000-0000-0000-0000-000000009601',
  '00000000-0000-0000-0000-000000009611','needs','Child',true,
  '00000000-0000-0000-0000-000000009631',2);
insert into public.budget_transactions(id,user_id,cycle_id,bucket,amount,occurred_at)
select '00000000-0000-0000-0000-000000009641','00000000-0000-0000-0000-000000009601',
  '00000000-0000-0000-0000-000000009611','needs',459.916,(value-5)::timestamp
from rollover_today;

insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
select '00000000-0000-0000-0000-000000009613','00000000-0000-0000-0000-000000009603',value-830,value-800,1,.5,.3,.2
from rollover_today;
insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
select '00000000-0000-0000-0000-000000009614','00000000-0000-0000-0000-000000009603',value+400,value+430,1,.5,.3,.2
from rollover_today;

set local role anon;
select set_config('request.jwt.claim.sub','',true);
select throws_ok($$insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
  select '00000000-0000-0000-0000-000000009655','00000000-0000-0000-0000-000000009601',value-3,value+10,1,.5,.3,.2 from rollover_today$$,
  '42501','new row violates row-level security policy for table "budget_cycles"',
  'anonymous insert cannot learn whether another user has an overlapping cycle');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009601',true);
select throws_ok($$select public.advance_due_budget_cycles('00000000-0000-0000-0000-000000009602')$$,
  '42501','budget cycle owner does not match session','cycle transition rejects a different expected owner');

create temp table auto_result(data jsonb) on commit drop;
insert into auto_result select public.advance_due_budget_cycles('00000000-0000-0000-0000-000000009601');
select is((select (data->>'transition_count')::integer from auto_result),1,'one due cycle is advanced');
select is((select (data->'transitions'->0->>'source_cycle_id')::uuid from auto_result),
  '00000000-0000-0000-0000-000000009611'::uuid,'the due cycle is recorded as the source');
select is((select (data->'transitions'->0->>'savings_snapshot')::numeric from auto_result),
  0.01::numeric,'automatic savings subtracts exact spending before rounding the prorated surplus');
select is((select count(*) from public.vault_deposits where user_id=auth.uid() and source_cycle_id='00000000-0000-0000-0000-000000009611'),
  1::bigint,'positive savings is written once to the Vault');
select is((select amount from public.vault_deposits where user_id=auth.uid() and source_cycle_id='00000000-0000-0000-0000-000000009611'),
  0.01::numeric,'Vault keeps the close-time exact-surplus amount');
select is((select count(*) from public.budget_categories where user_id=auth.uid()
  and cycle_id=(select (data->'transitions'->0->>'next_cycle_id')::uuid from auto_result)),
  2::bigint,'categories are cloned into the next cycle');
select ok((select child.parent_id=parent.id from public.budget_categories child
  join public.budget_categories parent on parent.user_id=child.user_id and parent.cycle_id=child.cycle_id
  where child.user_id=auth.uid() and child.cycle_id=(select (data->'transitions'->0->>'next_cycle_id')::uuid from auto_result)
    and child.name='Child' and parent.name='Parent'),'parent categories are inserted before child references');
select is((public.advance_due_budget_cycles('00000000-0000-0000-0000-000000009601')->>'transition_count')::integer,
  0,'lost-response retry does not duplicate a committed transition');
insert into public.budget_transactions(id,user_id,cycle_id,bucket,amount,occurred_at)
select '00000000-0000-0000-0000-000000009642','00000000-0000-0000-0000-000000009601',
  '00000000-0000-0000-0000-000000009611','needs',10,(value-4)::timestamp
from rollover_today;
select is((public.advance_due_budget_cycles('00000000-0000-0000-0000-000000009601')->>'transition_count')::integer,
  0,'late expenses do not reopen the saved rollover');
select is((select amount from public.vault_deposits where user_id=auth.uid() and source_cycle_id='00000000-0000-0000-0000-000000009611'),
  0.01::numeric,'late expenses do not rewrite a saved close-time Savings amount');
select throws_ok($$insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
  select '00000000-0000-0000-0000-000000009651',auth.uid(),value-1,value+10,1,.5,.3,.2 from rollover_today$$,
  '23P01','budget cycle overlaps an existing cycle','new cycle inserts cannot overlap a saved cycle');

-- A legacy committed deposit bypasses the tax calculator and remains unchanged.
reset role;
select set_config('request.jwt.claim.sub','',true);
insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
select '00000000-0000-0000-0000-000000009612','00000000-0000-0000-0000-000000009602',value-15,value-2,1,.5,.3,.2
from rollover_today;
insert into public.income_sources(id,user_id,name,type,amount,apply_deductions)
values ('00000000-0000-0000-0000-000000009622','00000000-0000-0000-0000-000000009602','Salary','primary',1000,true);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009602',true);
select public.insert_budget_rollover_deposit(public.read_budget_history_revision(),
  (select revision from public.read_budget_rollover_income_revision()),
  '00000000-0000-0000-0000-000000009652','00000000-0000-0000-0000-000000009612',12.34,12.34,
  'Legacy close-time savings',now(),now());
select is((public.advance_due_budget_cycles('00000000-0000-0000-0000-000000009602')->>'transition_count')::integer,
  1,'a legacy saved rollover can be attached to its next cycle without recalculating tax');
select is((select amount from public.vault_deposits where id='00000000-0000-0000-0000-000000009652'),
  12.34::numeric,'automatic transition preserves an existing rollover amount');
insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
select '00000000-0000-0000-0000-000000009612','00000000-0000-0000-0000-000000009602',value-15,value+5,1,.5,.3,.2
from rollover_today
on conflict(id) do update set end_date=excluded.end_date;
select is((select end_date from public.budget_cycles where id='00000000-0000-0000-0000-000000009612'),
  (select value+5 from rollover_today),'same-ID cycle upsert still supports the existing payday update path');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009603',true);
create temp table catchup_batch(data jsonb) on commit drop;
insert into catchup_batch select public.advance_due_budget_cycles('00000000-0000-0000-0000-000000009603');
select is((select (data->>'transition_count')::integer from catchup_batch),24,'catch-up caps each server batch at 24 transitions');
select ok((select (data->>'has_more')::boolean from catchup_batch),'catch-up reports remaining due cycles beyond the first batch');
truncate catchup_batch;
insert into catchup_batch select public.advance_due_budget_cycles('00000000-0000-0000-0000-000000009603');
select ok((select (data->>'transition_count')::integer > 0 and not (data->>'has_more')::boolean from catchup_batch),
  'a follow-up batch advances the remaining gap until the next cycle reaches today');

select * from finish();
rollback;
