-- Supabase's default pg_prove recursively discovers .sql fixtures.
\if :{?budget_history_include_fixture}
\else
select '1..0 # SKIP included by budget_history_api.test.sql';
\quit
\endif
-- Included in the pgTAP test transaction. All identities and ledger rows are synthetic.
create function pg_temp.key(label text) returns uuid language sql immutable as $$
  select md5('cediwise-budget-history-api-test/' || label)::uuid
$$;
create function pg_temp.as_owner(label text) returns text language sql volatile as $$
  select set_config('request.jwt.claim.sub', pg_temp.key(label)::text, true)
$$;
insert into auth.users(id, email) values
  (pg_temp.key('A'), 'history-a@example.invalid'), (pg_temp.key('B'), 'history-b@example.invalid');

create function pg_temp.make_cycle(owner_label text, label text, start_day date) returns void language sql as $$
  insert into public.budget_cycles(id,user_id,start_date,end_date,payday_day,needs_pct,wants_pct,savings_pct)
  values (pg_temp.key(label),pg_temp.key(owner_label),start_day,start_day+27,1,.5,.3,.2)
$$;
create function pg_temp.make_tx(label text, owner_label text, cycle_label text, happened timestamptz,
  tx_note text default null, cat_label text default null, tx_bucket text default 'needs') returns void language sql as $$
  insert into public.budget_transactions(id,user_id,cycle_id,category_id,bucket,amount,note,occurred_at)
  values (pg_temp.key(label),pg_temp.key(owner_label),pg_temp.key(cycle_label),pg_temp.key(cat_label),
    tx_bucket,1.23,tx_note,happened)
$$;
create function pg_temp.seed_boundaries() returns void language sql as $$
  insert into public.budget_transactions(id,user_id,cycle_id,bucket,amount,note,occurred_at)
    select pg_temp.key('boundary/' || n || '/' || i),pg_temp.key('A'),pg_temp.key('cycle-a'),
      'needs',1,'boundary/' || n || '/',
      -- The 1000-row set has 250 newer, 500 tied across the boundary and 250 older rows.
      case when n = 1000 and i <= 250 then timestamptz '2026-11-15 12:00:00.123457Z'
           when n = 1000 and i > 750 then timestamptz '2026-11-14 12:00Z'
           else timestamptz '2026-11-15 12:00:00.123456Z'
      end
    from (values (499),(500),(501),(1000)) sizes(n)
    cross join lateral generate_series(1,n) i
$$;

-- Different owner and ledger from the Task 1 pagination fixtures. New York
-- changes offset during the seven elapsed days ending March 9. The long-range
-- cases add intermediate cycles only after testing the sparse-cycle rules.
create function pg_temp.seed_aggregate_history() returns void language plpgsql as $$
begin
  perform pg_temp.make_cycle('C','historic','2025-03-01');
  perform pg_temp.make_cycle('C','active','2026-03-01');
  insert into public.budget_categories(id,user_id,cycle_id,bucket,name,icon) values
    (pg_temp.key('old-food'),pg_temp.key('C'),pg_temp.key('historic'),'needs','FOOD','Wallet'),
    (pg_temp.key('new-food'),pg_temp.key('C'),pg_temp.key('active'),'wants',E'\tFood ','ShoppingCart');
  insert into public.debts(id,user_id,name,total_amount,remaining_amount,monthly_payment)
    values(pg_temp.key('debt'),pg_temp.key('C'),'test debt',100,90,10);
  insert into public.budget_transactions(id,user_id,cycle_id,category_id,bucket,occurred_at,amount,note,debt_id)
    select pg_temp.key('agg-'||n),pg_temp.key('C'),pg_temp.key(cycle),pg_temp.key(category),bucket,
      happened::timestamptz,amount,'50%_test',case when n=5 then pg_temp.key('debt') end
    from (values
      (1,'active','new-food','wants','2026-03-03 03:59:59.999999Z',1.125),
      (2,'historic','old-food','needs','2026-03-03 04:00Z',2.345),
      (3,'historic','old-food','needs','2026-03-08 03:59:59.999999Z',3.125),
      (4,'active','new-food','wants','2026-03-08 04:00Z',4.875),
      (5,'historic',null,'needs','2026-03-09 04:00Z',5.50),
      (6,'active',null,'savings','2026-03-10 04:00Z',6.0),
      (7,'historic',null,'needs','2026-02-08 04:00Z',7.0),
      (8,'active',null,'savings','2026-02-10 04:00Z',8.0),
      (9,'historic','old-food','needs','2026-03-01 04:59:59.999999Z',9.005),
      (10,'active','new-food','wants','2026-03-01 05:00Z',10.01),
      (11,'historic',null,'needs','2026-04-01 04:00Z',11.0),
      (12,'active','new-food','wants','2024-06-01 00:00Z',12.345)
    ) vals(n,cycle,category,bucket,happened,amount);
end;
$$;

create function pg_temp.insights(range_key text) returns jsonb language sql stable as $$
  select to_jsonb(i) from public.read_budget_insights(range_key,'auto',public.read_budget_history_revision(),
    'America/New_York','2026-03-09 19:00Z') i
$$;

create function pg_temp.mutate(intent text, entity text, operation text, record_label text, payload jsonb default '{}')
returns jsonb language sql volatile as $$
  select to_jsonb(r) from public.apply_budget_mutation(pg_temp.key(intent),entity,operation,pg_temp.key(record_label),payload) r
$$;

create function pg_temp.breakdown_amounts(insights jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(jsonb_build_array(item->'amount',item->'count') order by n),'[]')
    from jsonb_array_elements(insights->'category_breakdown') with ordinality e(item,n)
$$;

-- Legacy single-column FKs can hold mixed-owner graphs, and PostgreSQL NUMERIC
-- permits NaN and Infinity through the original nonnegative check.
create function pg_temp.seed_legacy_dependents() returns void language plpgsql as $$
begin
  insert into auth.users(id,email) values(pg_temp.key('E'),'history-e@example.invalid'),(pg_temp.key('F'),'history-f@example.invalid');
  perform pg_temp.make_cycle('E','cycle-e','2026-03-01');
  perform pg_temp.make_cycle('E','cache-cycle','2025-03-01');
  perform pg_temp.make_cycle('F','cycle-f','2026-03-01');
  insert into public.budget_categories(id,user_id,cycle_id,bucket,name) select pg_temp.key(label),
    pg_temp.key('E'),pg_temp.key('cycle-e'),'needs','private E category '||label
    from unnest(array['mixed-tree','mixed-tx','mixed-debt','mixed-recurring','mixed-pattern','clean-tree',
      'clean-foreign-cycle-cat']) label;
  insert into public.budget_categories(id,user_id,cycle_id,bucket,name,parent_id) values
    (pg_temp.key('mixed-branch'),pg_temp.key('E'),pg_temp.key('cycle-e'),'needs','branch',pg_temp.key('mixed-tree')),
    (pg_temp.key('foreign-child'),pg_temp.key('F'),pg_temp.key('cycle-f'),'needs','foreign',pg_temp.key('mixed-branch')),
    (pg_temp.key('clean-child'),pg_temp.key('E'),pg_temp.key('cycle-e'),'needs','child',pg_temp.key('clean-tree'));
  perform pg_temp.make_tx('clean-linked','E','cycle-e','2025-05-01',null,'clean-child');
  insert into public.budget_transactions(id,user_id,cycle_id,category_id,bucket,occurred_at,amount)
    select pg_temp.key('legacy-'||n),pg_temp.key('F'),pg_temp.key('cycle-f'),pg_temp.key('mixed-tx'),
      'needs',timestamptz '2026-03-09 12:00Z'+n*interval '1 minute',amount
    from (values(1,'NaN'::numeric),(2,'Infinity'::numeric),(3,6.25),(4,1e400::numeric)) fixture(n,amount);
  insert into public.budget_transactions(id,user_id,cycle_id,bucket,occurred_at,amount)
    values(pg_temp.key('legacy-cycle-ref'),pg_temp.key('F'),pg_temp.key('cycle-e'),'needs','2025-03-09 13:00Z',1);
  insert into public.budget_transactions(id,user_id,cycle_id,category_id,bucket,occurred_at,amount)
    values(pg_temp.key('clean-foreign-cycle-tx'),pg_temp.key('E'),pg_temp.key('cycle-f'),
      pg_temp.key('clean-foreign-cycle-cat'),'needs','2026-03-09 11:00Z',1);
  insert into public.ai_analysis_cache(id,user_id,cycle_id,analysis_type,input_hash,model_used,result)
    values(pg_temp.key('foreign-ai-cache'),pg_temp.key('F'),pg_temp.key('cache-cycle'),
      'budget_summary','legacy-cache-hash','test-model','{}'::jsonb);
  insert into public.debts(id,user_id,name,total_amount,remaining_amount,monthly_payment,category_id)
    values(pg_temp.key('foreign-debt'),pg_temp.key('F'),'test debt',10,9,1,pg_temp.key('mixed-debt'));
  insert into public.recurring_expenses(id,user_id,name,amount,bucket,category_id)
    values(pg_temp.key('foreign-recurring'),pg_temp.key('F'),'test bill',10,'needs',pg_temp.key('mixed-recurring'));
  insert into public.spending_patterns(id,user_id,cycle_id,category_id)
    values(pg_temp.key('foreign-pattern'),pg_temp.key('F'),pg_temp.key('cycle-f'),pg_temp.key('mixed-pattern'));
end;
$$;
