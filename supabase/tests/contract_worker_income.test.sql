begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_temp;
select no_plan();

-- A has varying pay, B is salaried, C is a stranger to both.
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-000000009801','pay-a@example.invalid'),
  ('00000000-0000-0000-0000-000000009802','pay-b@example.invalid'),
  ('00000000-0000-0000-0000-000000009803','pay-c@example.invalid');
insert into public.profiles(id) values
  ('00000000-0000-0000-0000-000000009801'), ('00000000-0000-0000-0000-000000009802'), ('00000000-0000-0000-0000-000000009803')
  on conflict (id) do nothing;

create temp table today(value date) on commit drop;
insert into today values (timezone('Africa/Accra', now())::date);
grant select on today to authenticated;

select is((select work_type || '/' || income_pattern from public.profiles where id='00000000-0000-0000-0000-000000009802'),
  'salaried/fixed', 'existing accounts stay salaried with fixed pay');

-- Settings.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009801',true);
select throws_ok($$update public.profiles set income_pattern='variable' where id=auth.uid()$$, '23514', null,
  'varying pay needs a monthly budget');
select throws_ok($$update public.profiles set income_pattern='variable', monthly_budget_target='NaN' where id=auth.uid()$$, '23514', null,
  'the monthly budget must be a real amount');
select lives_ok($$update public.profiles set work_type='contract', income_pattern='variable', tax_treatment='client_withholds',
  monthly_budget_target=1500, low_month_income=800 where id=auth.uid()$$, 'varying pay is saved with a monthly budget');

-- Budget months. The insert does not mention income at all, like an older app.
insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
select '00000000-0000-0000-0000-000000009811', auth.uid(), (value - interval '2 months')::date + 1,
  ((value - interval '2 months')::date + 1 + interval '1 month')::date - 1, 1,.5,.3,.2 from today;
select results_eq($$select income_mode, income_target from public.budget_cycles where user_id=auth.uid()$$,
  $$values ('variable'::text, 1500::numeric)$$, 'a new month takes its pay type from the account');
select throws_ok($$update public.budget_cycles set income_target=null where user_id=auth.uid()$$, '23514', null,
  'a varying-pay month keeps a monthly budget');
insert into public.budget_categories(user_id,cycle_id,bucket,name,limit_amount)
values (auth.uid(),'00000000-0000-0000-0000-000000009811','needs','Food',750);

-- Payments.
select lives_ok($$insert into public.income_payments(id,user_id,kind,received_on,amount_received)
  select '00000000-0000-0000-0000-000000009821', auth.uid(), 'opening', start_date, 900 from public.budget_cycles where user_id=auth.uid()$$,
  'starting money is recorded');
select throws_ok($$insert into public.income_payments(id,user_id,kind,received_on,amount_received)
  values (gen_random_uuid(),auth.uid(),'payment',current_date,0)$$, '23514', null, 'a payment must be above zero');
select lives_ok($$insert into public.income_payments(id,user_id,kind,received_on,amount_received)
  values ('00000000-0000-0000-0000-000000009822',auth.uid(),'opening',current_date,0)$$, 'starting money can be zero');
select throws_ok($$insert into public.income_payments(id,user_id,kind,received_on,amount_received)
  values (gen_random_uuid(),auth.uid(),'payment',current_date,'NaN')$$, '23514', null, 'a payment must be a real amount');
select throws_ok($$insert into public.income_payments(id,user_id,kind,received_on,amount_received)
  values (gen_random_uuid(),auth.uid(),'payment',current_date,10.005)$$, '23514', null, 'amounts stop at pesewas');
select throws_ok($$insert into public.income_payments(id,user_id,kind,received_on,amount_received,tax_withheld)
  values (gen_random_uuid(),auth.uid(),'payment',current_date,10,-1)$$, '23514', null, 'tax held back cannot be negative');
select throws_ok($$insert into public.income_payments(id,user_id,kind,received_on,amount_received)
  values (gen_random_uuid(),auth.uid(),'payment',current_date + 2,10)$$, '22023', 'payment date is in the future', 'future payments are refused');
select throws_ok($$insert into public.income_payments(id,user_id,kind,received_on,amount_received)
  values (gen_random_uuid(),'00000000-0000-0000-0000-000000009802','payment',current_date,10)$$, '42501', null, 'nobody records a payment for someone else');
select lives_ok($$insert into public.income_payments(id,user_id,kind,received_on,amount_received)
  values ('00000000-0000-0000-0000-000000009822',auth.uid(),'opening',current_date,0) on conflict (id) do nothing$$, 'a retry is accepted');
select is((select count(*) from public.income_payments where user_id=auth.uid()), 2::bigint, 'and changes nothing');

-- Rollover: money left stays in the budget. A kept salary row is ignored.
insert into public.income_sources(user_id,name,type,amount,apply_deductions) values (auth.uid(),'Old salary','primary',9000,false);
insert into public.budget_transactions(user_id,cycle_id,bucket,amount,occurred_at)
select auth.uid(), id, 'needs', 500, start_date + 3 from public.budget_cycles where user_id=auth.uid();
select is((public.advance_due_budget_cycles(auth.uid())->>'transition_count')::int, 1, 'the ended month rolls over');
select is((select count(*) from public.vault_deposits where user_id=auth.uid()), 0::bigint, 'nothing is moved to Savings');
select results_eq($$select income_mode, income_target from public.budget_cycles where user_id=auth.uid() order by start_date desc limit 1$$,
  $$values ('variable'::text, 1500::numeric)$$, 'the next month has varying pay too');
select is((select limit_amount from public.budget_categories g join public.budget_cycles c on c.id=g.cycle_id
  where c.user_id=auth.uid() order by c.start_date desc limit 1), 750::numeric, 'the plan is copied over');
select is((select count(*) from public.read_cycle_rollovers()), 0::bigint, 'the Savings list does not mention varying-pay months');
select throws_ok($$select public.insert_budget_rollover_deposit(0,0,gen_random_uuid(),'00000000-0000-0000-0000-000000009811',400,900)$$,
  '22023', 'varying-pay months keep leftover money in the budget', 'an older app cannot move it to Savings either');

-- The worked example in the design: 900 in, 500 used, then 3,000 in and 1,500 used.
insert into public.income_payments(id,user_id,kind,received_on,amount_received,tax_withheld,payer)
select '00000000-0000-0000-0000-000000009823',auth.uid(),'payment',max(start_date),3000,243.24,'Client' from public.budget_cycles where user_id=auth.uid();
insert into public.budget_transactions(user_id,cycle_id,bucket,amount,occurred_at)
select auth.uid(), id, 'needs', 1500, start_date from public.budget_cycles where user_id=auth.uid() order by start_date desc limit 1;
create temp table months on commit drop as
  select m.* from jsonb_to_recordset(public.read_variable_income_state()->'months') as m(
    cycle_id uuid, start_date date, plan_income numeric, carried_in numeric, carried_in_unconfirmed boolean, received numeric,
    available numeric, cycle_income numeric, buffer numeric, used numeric, left_now numeric, carried_out numeric);
select results_eq($$select carried_in,received,available,cycle_income,buffer,used,left_now,carried_out from months order by start_date$$,
  $$values (0::numeric,900::numeric,900::numeric,900::numeric,0::numeric,500::numeric,400::numeric,400::numeric),
           (400,3000,3400,1500,1900,1500,1900,1900)$$, 'both months match the worked example');

select results_eq($$select (m->>'starts_fresh')::boolean, (m->>'entries')::int, m->'carried_in_confirmed'
  from jsonb_array_elements(public.read_variable_income_state()->'months') m order by m->>'start_date'$$,
  $$values (true, 1, 'null'::jsonb), (false, 1, 'null'::jsonb)$$, 'phones get what they need to redo the sums offline');

-- Changing an old payment changes what was carried, and refreshes saved totals on the phone.
create temp table before on commit drop as select public.read_variable_income_state()->>'revision' as revision;
update public.income_payments set amount_received=700 where id='00000000-0000-0000-0000-000000009821';
select is((public.read_variable_income_state()->'months'->1->>'carried_in')::numeric, 200::numeric, 'an edited payment carries through');
select isnt(public.read_variable_income_state()->>'revision', (select revision from before), 'phones are told to refresh');
update public.budget_transactions set amount=2000 where user_id=auth.uid() and cycle_id='00000000-0000-0000-0000-000000009811';
select is((public.read_variable_income_state()->'months'->0->>'left_now')::numeric, -1300::numeric, 'overspending shows');
select is((public.read_variable_income_state()->'months'->1->>'carried_in')::numeric, 0::numeric, 'but is not carried');

-- A month with no expenses leaves a guess until the person confirms it.
delete from public.budget_transactions where user_id=auth.uid() and cycle_id='00000000-0000-0000-0000-000000009811';
select is(public.read_variable_income_state()->'months'->1->'carried_in_unconfirmed', 'true'::jsonb, 'unlogged months are unconfirmed');
update public.budget_cycles set carried_in_confirmed=50 where user_id=auth.uid() and id<>'00000000-0000-0000-0000-000000009811';
select is(public.read_variable_income_state()->'months'->1->'carried_in_unconfirmed', 'false'::jsonb, 'an answer confirms it');
select is((public.read_variable_income_state()->'months'->1->>'carried_in')::numeric, 50::numeric, 'and replaces the guess');

-- Switching back to a salary leaves past months alone.
update public.profiles set income_pattern='fixed' where id=auth.uid();
insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
select '00000000-0000-0000-0000-000000009812', auth.uid(), max(end_date)+1, max(end_date)+30, 1,.5,.3,.2 from public.budget_cycles where user_id=auth.uid();
select is((select count(*) from public.budget_cycles where user_id=auth.uid() and income_mode='variable'), 2::bigint, 'past months keep varying pay');
select is((select income_mode from public.budget_cycles where id='00000000-0000-0000-0000-000000009812'), 'fixed', 'the next month uses fixed pay');

-- Strangers and signed-out callers.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009803',true);
select is((select count(*) from public.income_payments), 0::bigint, 'another account sees no payments');
select is(public.read_variable_income_state()->'months', '[]'::jsonb, 'and no months');
update public.income_payments set amount_received=1;
delete from public.income_payments;
reset role;
select is((select sum(amount_received) from public.income_payments where user_id='00000000-0000-0000-0000-000000009801'), 3700::numeric, 'and cannot change them');
set local role anon;
select throws_ok($$select * from public.income_payments$$, '42501', null, 'signed-out callers cannot read payments');
select throws_ok($$select public.read_variable_income_state()$$, '42501', null, 'or months');
reset role;

-- The AI's copy of the same sums is for the server only.
set local role authenticated;
select throws_ok($$select public.read_variable_income_state_for('00000000-0000-0000-0000-000000009801')$$, '42501', null, 'signed-in callers cannot ask about someone else');
reset role;
set local role service_role;
select is(jsonb_array_length(public.read_variable_income_state_for('00000000-0000-0000-0000-000000009801')->'months'), 2, 'the server can read one person''s months');
select is(public.read_variable_income_state_for('00000000-0000-0000-0000-000000009803')->'months', '[]'::jsonb, 'and nothing for someone without them');
reset role;

-- Salaried accounts behave as before.
insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
select '00000000-0000-0000-0000-000000009813','00000000-0000-0000-0000-000000009802', value-31, value-1, 1,.5,.3,.2 from today;
insert into public.income_sources(user_id,name,type,amount,apply_deductions) values ('00000000-0000-0000-0000-000000009802','Pay','primary',3044,false);
insert into public.budget_transactions(user_id,cycle_id,bucket,amount,occurred_at)
select '00000000-0000-0000-0000-000000009802','00000000-0000-0000-0000-000000009813','needs',2800,(value-5)::timestamp from today;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009802',true);
select lives_ok($$select public.advance_due_budget_cycles(auth.uid())$$, 'a salaried month rolls over');
select is((select amount from public.vault_deposits where user_id=auth.uid()), 300::numeric, 'and moves leftover pay to Savings');

-- Reset clears payments and keeps the pay settings, as it does for salary.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000009801',true);
select lives_ok($$select public.reset_budget(auth.uid(), gen_random_uuid())$$, 'a budget reset runs');
select is((select count(*) from public.income_payments where user_id=auth.uid()), 0::bigint, 'payments are cleared');
select is((select monthly_budget_target from public.profiles where id=auth.uid()), 1500::numeric, 'the monthly budget setting is kept');

-- Account deletion.
insert into public.income_payments(id,user_id,kind,received_on,amount_received)
values (gen_random_uuid(),auth.uid(),'payment',current_date,10);
reset role;
delete from auth.users where id='00000000-0000-0000-0000-000000009801';
select is((select count(*) from public.income_payments where user_id='00000000-0000-0000-0000-000000009801'), 0::bigint, 'deleting the account deletes its payments');

select * from finish();
rollback;
