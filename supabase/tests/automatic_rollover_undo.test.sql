begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_temp;
select no_plan();

create temp table today(value date) on commit drop;
insert into today values (timezone('Africa/Accra', now())::date);
grant select on today to authenticated;

-- A logged September to December, B was away and logged nothing, C is a stranger.
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-000000009701','undo-a@example.invalid'),
  ('00000000-0000-0000-0000-000000009702','undo-b@example.invalid'),
  ('00000000-0000-0000-0000-000000009703','undo-c@example.invalid');
insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
select ('00000000-0000-0000-0000-00000000971' || n)::uuid, ('00000000-0000-0000-0000-00000000970' || n)::uuid,
  case n when 1 then value - 31 else value - 95 end, case n when 1 then value - 1 else value - 65 end, 1,.5,.3,.2
from today, generate_series(1,2) n;
insert into public.income_sources(user_id,name,type,amount,apply_deductions)
select ('00000000-0000-0000-0000-00000000970' || n)::uuid,'Pay','primary',3044,false from generate_series(1,2) n;
insert into public.budget_transactions(user_id,cycle_id,bucket,amount,occurred_at)
select '00000000-0000-0000-0000-000000009701','00000000-0000-0000-0000-000000009711','needs',2800,(value-5)::timestamp from today;

set local role authenticated;

-- Switched off on another phone: this phone's stale setting does not count.
reset role;
insert into public.profiles(id, budget_engine_mode) values ('00000000-0000-0000-0000-000000009701','recommend_only')
  on conflict (id) do update set budget_engine_mode = excluded.budget_engine_mode;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009701',true);
select is((public.advance_due_budget_cycles('00000000-0000-0000-0000-000000009701')->>'transition_count')::int, 0, 'nothing moves when the account switched it off');
select is((select count(*) from public.vault_deposits where user_id=auth.uid()), 0::bigint, 'and nothing is saved');
reset role;
update public.profiles set budget_engine_mode='auto_apply_safe_rules' where id='00000000-0000-0000-0000-000000009701';
set local role authenticated;

-- Payday: ₵300 was left, and it moves once.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009701',true);
select is((public.advance_due_budget_cycles('00000000-0000-0000-0000-000000009701')->>'transition_count')::int, 1, 'the ended cycle rolls over');
select is((select amount from public.read_cycle_rollovers()), 300::numeric, 'the person can see how much was moved');
select ok((select can_undo and not nothing_logged from public.read_cycle_rollovers()), 'a fresh move can be undone');

-- Nobody else can see it or undo it.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009703',true);
select is((select count(*) from public.read_cycle_rollovers()), 0::bigint, 'another account sees nothing');
select throws_ok($$select public.undo_cycle_rollover('00000000-0000-0000-0000-000000009711')$$, '22023',
  'unknown automatic rollover', 'another account cannot undo it');

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009701',true);
select is((public.undo_cycle_rollover('00000000-0000-0000-0000-000000009711')->>'amount')::numeric, 300::numeric, 'undo reports what went back');
select is((select sum(amount) from public.vault_deposits where user_id=auth.uid()), 0::numeric, 'Savings is back to where it was');
select is((select (rollover_from_previous->>'savings')::numeric from public.budget_cycles
  where user_id=auth.uid() order by start_date desc limit 1), 0::numeric, 'the new cycle no longer shows the moved amount');
select is((select count(*) from public.budget_cycles where user_id=auth.uid()), 2::bigint, 'the new cycle stays');
select ok((select undone_at is not null and not can_undo from public.read_cycle_rollovers()), 'the list shows it was undone');
select lives_ok($$select public.undo_cycle_rollover('00000000-0000-0000-0000-000000009711')$$, 'a second tap changes nothing');
select is((public.advance_due_budget_cycles('00000000-0000-0000-0000-000000009701')->>'transition_count')::int, 0, 'an undone move is not made again');
select throws_ok($$update public.vault_deposits set amount=300 where user_id=auth.uid()$$, '42501', null, 'the amount still cannot be written directly');

-- Away for three months: cycles catch up, no salary is recorded as saved.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009702',true);
select ok((public.advance_due_budget_cycles('00000000-0000-0000-0000-000000009702')->>'transition_count')::int >= 2, 'missed cycles are caught up');
select is((select count(*) from public.vault_deposits where user_id=auth.uid()), 0::bigint, 'cycles with nothing logged move nothing');
select ok((select bool_and(nothing_logged and not can_undo) from public.read_cycle_rollovers()), 'the list says nothing was logged');

-- Old moves can no longer be undone.
reset role;
update public.budget_cycle_transition_receipts set recorded_at = now() - interval '31 days', undone_at = null
  where user_id='00000000-0000-0000-0000-000000009701';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009701',true);
select throws_ok($$select public.undo_cycle_rollover('00000000-0000-0000-0000-000000009711')$$, '22023',
  'this rollover is too old to undo', 'undo closes after 30 days');

reset role;
set local role anon;
select throws_ok($$select * from public.read_cycle_rollovers()$$, '42501', null, 'signed-out callers are refused');
reset role;
select * from finish();
rollback;
