-- Cycles, categories and transactions each have their own user_id FK to auth.users
-- (ON DELETE CASCADE) and self RLS policies using/checking user_id = auth.uid().
-- Child FKs are by ID, not (owner, ID). Cycle deletion cascades to categories
-- and transactions; category parent deletion cascades to children, and deleting
-- a category sets its transactions' category_id to NULL. A debt FK has NO ACTION.
create table public.budget_history_revisions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null check (revision > 0)
);
alter table public.budget_history_revisions enable row level security;
create policy budget_history_read_own_revision on public.budget_history_revisions
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.budget_history_revisions from public, anon, authenticated, service_role;
grant select on public.budget_history_revisions to authenticated;

-- Internal helpers are callable by invoker functions but outside exposed API schemas.
create schema budget_history_private;
revoke all on schema budget_history_private from public, anon, authenticated, service_role;
grant usage on schema budget_history_private to authenticated;

create function budget_history_private.advance_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  previous_owner uuid;
  next_owner uuid;
begin
  if tg_op <> 'INSERT' then previous_owner := old.user_id; end if;
  if tg_op <> 'DELETE' then next_owner := new.user_id; end if;
  -- Restrict to still-existing owners during the auth.users deletion cascade.
  -- Sorting also gives both directions of an ownership transfer the same lock order.
  insert into public.budget_history_revisions as r (user_id, revision)
    select u.id, 1 from auth.users u
    where u.id in (previous_owner, next_owner) order by u.id
  on conflict (user_id) do update set revision = r.revision + 1;
  return null;
end;
$$;
revoke all on function budget_history_private.advance_revision() from public, anon, authenticated, service_role;

create trigger budget_history_transaction_revision after insert or update or delete on public.budget_transactions
  for each row execute function budget_history_private.advance_revision();
create trigger budget_history_category_revision after insert or update or delete on public.budget_categories
  for each row execute function budget_history_private.advance_revision();
create trigger budget_history_cycle_revision after insert or update or delete on public.budget_cycles
  for each row execute function budget_history_private.advance_revision();

-- Pre-migration history starts at revision zero. STABLE read functions use the
-- caller statement's snapshot throughout, including nested validation queries.
create function public.read_budget_history_revision(p_expected_revision bigint default null)
returns bigint language plpgsql stable security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  snapshot_revision bigint;
begin
  if owner_id is null then raise exception 'authentication required' using errcode = '42501'; end if;
  select coalesce((select r.revision from public.budget_history_revisions r where r.user_id = owner_id), 0)
    into snapshot_revision;
  if p_expected_revision is not null and p_expected_revision <> snapshot_revision then
    raise exception 'budget history revision changed' using errcode = '40001';
  end if;
  return snapshot_revision;
end;
$$;

create function public.read_budget_history_setup(p_expected_revision bigint default null)
returns table (revision bigint, cycles jsonb, categories jsonb)
language sql stable security invoker set search_path = '' as $$
  select public.read_budget_history_revision(p_expected_revision),
    coalesce((select jsonb_agg(to_jsonb(c) order by c.start_date, c.id)
      from public.budget_cycles c where c.user_id = (select auth.uid())), '[]'),
    coalesce((select jsonb_agg(to_jsonb(c) order by c.sort_order, c.id)
      from public.budget_categories c where c.user_id = (select auth.uid())), '[]')
$$;

create function budget_history_private.validate_query(
  p_expected_revision bigint, p_bucket text, p_cycle_id uuid,
  p_window_start timestamptz, p_window_end timestamptz, p_month_start date, p_month_end date,
  p_time_zone text, p_cursor_occurred_at timestamptz default null, p_cursor_id uuid default null
) returns bigint language plpgsql stable security invoker set search_path = '' as $$
declare
  snapshot_revision bigint := public.read_budget_history_revision(p_expected_revision);
begin
  if (p_cursor_occurred_at is null) <> (p_cursor_id is null)
     or (p_cursor_id is not null and p_expected_revision is null) then
    raise exception 'cursor requires both fields and a revision' using errcode = '22023';
  end if;
  if (p_window_start is null) <> (p_window_end is null) or p_window_start >= p_window_end
     or (p_month_start is null) <> (p_month_end is null) or p_month_start >= p_month_end then
    raise exception 'invalid budget history range' using errcode = '22023';
  end if;
  if p_bucket is not null and p_bucket not in ('needs', 'wants', 'savings') then
    raise exception 'invalid budget bucket' using errcode = '22023';
  end if;
  if p_time_zone is null then raise exception 'time zone required' using errcode = '22023'; end if;
  perform timezone(p_time_zone, current_timestamp); -- validates even for an empty result
  if p_cycle_id is not null and not exists (
    select from public.budget_cycles c where c.id = p_cycle_id and c.user_id = (select auth.uid())
  ) then raise exception 'unknown budget cycle' using errcode = '22023'; end if;
  return snapshot_revision;
end;
$$;

-- JS Date uses the earlier instant for a repeated local clock time; PostgreSQL
-- normally chooses the later one. For gaps, both advance using the old offset.
create function budget_history_private.js_local_instant(p_local timestamp, p_zone text)
returns timestamptz language sql stable strict security invoker set search_path = '' as $$
  select case when prior < normal and (prior at time zone p_zone) = p_local then prior else normal end
  from (select p_local at time zone p_zone as normal,
    ((p_local - interval '24 hours') at time zone p_zone) + interval '24 hours' as prior) candidates
$$;

-- Inlineable owner-scoped predicate shared by page, month options and subtotals.
-- strpos performs literal matching, including %, _ and backslash. Client date
-- bounds use local midnights in p_time_zone and an exclusive end.
create function budget_history_private.filtered_transactions(
  p_search text, p_bucket text, p_cycle_id uuid, p_window_start timestamptz, p_window_end timestamptz,
  p_month_start date, p_month_end date, p_time_zone text
) returns setof public.budget_transactions language sql stable security invoker as $$
  select t.* from public.budget_transactions t
  left join public.budget_categories c on c.id = t.category_id and c.user_id = t.user_id
  where t.user_id = (select auth.uid())
    and (p_bucket is null or t.bucket = p_bucket)
    and ((p_cycle_id is null and p_window_start is null) or t.cycle_id = p_cycle_id
         or (t.occurred_at >= p_window_start and t.occurred_at < p_window_end))
    and (p_month_start is null or (t.occurred_at >= budget_history_private.js_local_instant(p_month_start::timestamp,p_time_zone)
         and t.occurred_at < budget_history_private.js_local_instant(p_month_end::timestamp,p_time_zone)))
    and (nullif(btrim(p_search), '') is null
         or strpos(lower(coalesce(t.note, '')), lower(btrim(p_search))) > 0
         or strpos(lower(coalesce(c.name, 'Uncategorized')), lower(btrim(p_search))) > 0)
$$;

-- Match the mobile budget transaction payload for paging and ID reconciliation.
create function budget_history_private.transaction_json(p_transaction public.budget_transactions)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', p_transaction.id, 'user_id', p_transaction.user_id, 'cycle_id', p_transaction.cycle_id,
    'bucket', p_transaction.bucket, 'category_id', p_transaction.category_id, 'amount', p_transaction.amount,
    'note', p_transaction.note, 'occurred_at', p_transaction.occurred_at, 'source', p_transaction.source,
    'debt_id', p_transaction.debt_id, 'created_at', p_transaction.created_at
  )
$$;

-- page size defaults to 100; positive lookahead distinguishes a full final page.
create function public.read_budget_history_page(
  p_expected_revision bigint default null, p_cursor_occurred_at timestamptz default null,
  p_cursor_id uuid default null, p_page_size integer default 100, p_search text default null,
  p_bucket text default null, p_cycle_id uuid default null, p_window_start timestamptz default null,
  p_window_end timestamptz default null, p_month_start date default null, p_month_end date default null,
  p_time_zone text default 'UTC'
) returns table (revision bigint, rows jsonb, next_cursor jsonb, has_more boolean)
language sql stable security invoker set search_path = '' as $$
  with controls as materialized (
    select budget_history_private.validate_query(p_expected_revision, p_bucket, p_cycle_id, p_window_start,
      p_window_end, p_month_start, p_month_end, p_time_zone, p_cursor_occurred_at, p_cursor_id) as revision,
      greatest(1, least(coalesce(p_page_size, 100), 500)) as size
  ), candidates as materialized (
    select t.id, t.occurred_at, t as transaction_row
    from budget_history_private.filtered_transactions(p_search, p_bucket, p_cycle_id, p_window_start,
      p_window_end, p_month_start, p_month_end, p_time_zone) t
    where p_cursor_id is null or t.occurred_at < p_cursor_occurred_at
      or (t.occurred_at = p_cursor_occurred_at and t.id > p_cursor_id)
    order by t.occurred_at desc, t.id limit (select size + 1 from controls)
  ), page as (
    select * from candidates order by occurred_at desc, id limit (select size from controls)
  ), result as (
    select coalesce(jsonb_agg(budget_history_private.transaction_json(p.transaction_row)
      order by p.occurred_at desc, p.id), '[]') as rows from page p
  )
  select c.revision, r.rows,
         case when m.has_more then jsonb_build_object('occurred_at', r.rows->-1->'occurred_at', 'id', r.rows->-1->'id') end,
         m.has_more
  from controls c cross join result r
  cross join lateral (select (select count(*) from candidates) > c.size as has_more) m
$$;

create function public.read_budget_history_months(
  p_expected_revision bigint default null, p_search text default null,
  p_bucket text default null, p_time_zone text default 'UTC'
) returns table (revision bigint, months jsonb)
language sql stable security invoker set search_path = '' as $$
  select budget_history_private.validate_query(p_expected_revision, p_bucket, null, null, null, null, null, p_time_zone),
    coalesce(jsonb_agg(m.month_start order by m.month_start desc), '[]')
  from (select distinct date_trunc('month', t.occurred_at at time zone p_time_zone)::date as month_start
    from budget_history_private.filtered_transactions(p_search, p_bucket, null, null, null, null, null, p_time_zone) t) m
$$;

-- Batched lookup for legacy cache provenance and editing a paged-only record.
create function public.read_budget_history_rows(p_expected_revision bigint, p_ids uuid[])
returns table (revision bigint, rows jsonb)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_expected_revision is null or p_ids is null or cardinality(p_ids) > 500 then
    raise exception 'lookup requires a revision and at most 500 IDs' using errcode = '22023';
  end if;
  return query select public.read_budget_history_revision(p_expected_revision),
    coalesce(jsonb_agg(budget_history_private.transaction_json(t) order by t.id), '[]')
    from public.budget_transactions t where t.user_id = (select auth.uid()) and t.id = any(p_ids);
end;
$$;

revoke all on all functions in schema budget_history_private from public, anon, authenticated, service_role;
grant execute on function budget_history_private.js_local_instant(timestamp,text),
  budget_history_private.validate_query(bigint,text,uuid,timestamptz,timestamptz,date,date,text,timestamptz,uuid),
  budget_history_private.filtered_transactions(text,text,uuid,timestamptz,timestamptz,date,date,text),
  budget_history_private.transaction_json(public.budget_transactions) to authenticated;

revoke all on function public.read_budget_history_revision(bigint), public.read_budget_history_setup(bigint),
  public.read_budget_history_page(bigint,timestamptz,uuid,int,text,text,uuid,timestamptz,timestamptz,date,date,text),
  public.read_budget_history_months(bigint,text,text,text), public.read_budget_history_rows(bigint,uuid[])
  from public, anon, authenticated, service_role;
grant execute on function public.read_budget_history_revision(bigint), public.read_budget_history_setup(bigint),
  public.read_budget_history_page(bigint,timestamptz,uuid,int,text,text,uuid,timestamptz,timestamptz,date,date,text),
  public.read_budget_history_months(bigint,text,text,text), public.read_budget_history_rows(bigint,uuid[]) to authenticated;

-- budgetHydrate.toNumber / Math.max(0, value) normalizes invalid legacy
-- amounts before any mobile reducer sees them. A numeric outside binary64's
-- range also needs normalization before attempting the cast.
create function budget_history_private.mobile_amount(p_amount numeric) returns double precision
language sql stable security invoker set search_path = '' as $$
  select case when p_amount>0 and p_amount<'Infinity'::numeric
    and pg_input_is_valid(p_amount::text,'pg_catalog.float8') then p_amount::double precision
    else 0::double precision end
$$;
revoke all on function budget_history_private.mobile_amount(numeric) from public,anon,authenticated,service_role;
grant execute on function budget_history_private.mobile_amount(numeric) to authenticated;

create function budget_history_private.mobile_sum_transition(p_state double precision,p_amount double precision)
returns double precision language plpgsql immutable security invoker set search_path = '' as $$
begin
  if p_amount is null then return p_state; end if;
  if p_amount::text in ('NaN','Infinity','-Infinity') then
    raise exception 'budget aggregate exceeds the finite client number range' using errcode='22003';
  end if;
  -- Preserve the actual binary64 state for JS-compatible rounding. The native
  -- float8 overflow is caught and surfaced as an unavailable aggregate result.
  begin
    return coalesce(p_state,0) + p_amount;
  exception when numeric_value_out_of_range then
    raise exception 'budget aggregate exceeds the finite client number range' using errcode='22003';
  end;
end;
$$;
revoke all on function budget_history_private.mobile_sum_transition(double precision,double precision)
  from public,anon,authenticated,service_role;
create aggregate budget_history_private.mobile_sum(double precision) (
  sfunc=budget_history_private.mobile_sum_transition, stype=double precision, initcond='0'
);
revoke all on function budget_history_private.mobile_sum(double precision) from public,anon,authenticated,service_role;
grant execute on function budget_history_private.mobile_sum(double precision) to authenticated;

-- Totals use explicit cycle membership, also for rows dated outside the cycle.
create function public.read_budget_cycle_totals(p_cycle_ids uuid[], p_expected_revision bigint default null)
returns table (revision bigint, cycles jsonb)
language plpgsql stable security invoker set search_path = '' set extra_float_digits = 1 as $$
declare
  checked bigint := public.read_budget_history_revision(p_expected_revision);
begin
  if p_cycle_ids is null or exists (
    select from unnest(p_cycle_ids) id where not exists
      (select from public.budget_cycles c where c.id = id.id and c.user_id = (select auth.uid()))
  ) then raise exception 'unknown budget cycle' using errcode = '22023'; end if;

  return query
    with amounts as (
      -- These are independent reductions of the same ordered mobile ledger.
      -- Adding pre-summed categories would change binary64 rounding.
      select t.cycle_id,t.bucket,t.category_id,grouping(t.bucket,t.category_id) as level,
        budget_history_private.mobile_sum(
          budget_history_private.mobile_amount(t.amount) order by t.occurred_at desc,t.id) as amount,count(*) as n
      from public.budget_transactions t
      where t.user_id = (select auth.uid()) and t.cycle_id = any(p_cycle_ids)
      group by grouping sets ((t.cycle_id),(t.cycle_id,t.bucket),(t.cycle_id,t.bucket,t.category_id))
    ), totals as (
      select cycle_id,max(amount) filter (where level=3) as total,max(n) filter (where level=3) as n,
        jsonb_build_object('needs',coalesce(max(amount) filter (where level=1 and bucket='needs'),0),
          'wants',coalesce(max(amount) filter (where level=1 and bucket='wants'),0),
          'savings',coalesce(max(amount) filter (where level=1 and bucket='savings'),0)) as buckets,
        jsonb_agg(jsonb_build_object('bucket',bucket,'category_id',category_id,'amount',amount,'count',n)
          order by bucket,category_id) filter (where level=0) as categories
      from amounts group by cycle_id
    )
    select checked, coalesce(jsonb_agg(jsonb_build_object('cycle_id', c.id, 'total', coalesce(t.total,0),
      'count', coalesce(t.n,0), 'buckets', coalesce(t.buckets,'{"needs":0,"wants":0,"savings":0}'),
      'categories', coalesce(t.categories,'[]')) order by c.start_date,c.id),'[]')
    from public.budget_cycles c left join totals t on t.cycle_id = c.id
    where c.user_id = (select auth.uid()) and c.id = any(p_cycle_ids);
end;
$$;

create function public.read_budget_month_totals(p_month date, p_expected_revision bigint default null,
  p_search text default null, p_bucket text default null, p_time_zone text default 'UTC')
returns table (revision bigint, total numeric, count bigint)
language plpgsql stable security invoker set search_path = '' set extra_float_digits = 1 as $$
declare
  month_end date := (p_month + interval '1 month')::date;
  checked bigint := budget_history_private.validate_query(p_expected_revision,p_bucket,null,null,null,
    p_month,month_end,p_time_zone);
begin
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    raise exception 'month must be a finite month start' using errcode = '22023';
  end if;
  return query select checked, coalesce(budget_history_private.mobile_sum(
      budget_history_private.mobile_amount(t.amount) order by t.occurred_at desc,t.id),0)::text::numeric, count(*)
    from budget_history_private.filtered_transactions(p_search,p_bucket,null,null,null,p_month,month_end,p_time_zone) t;
end;
$$;

-- This mirrors insightsData.ts. Dates parsed by JS from SQL DATE strings are UTC
-- midnight instants, even when the cycle label is formatted in another zone.
create function public.read_budget_insights(p_range text, p_chart_granularity text default 'auto',
  p_expected_revision bigint default null, p_time_zone text default 'UTC', p_as_of timestamptz default now())
returns table (revision bigint, granularity text, series jsonb, total_spent numeric,
  spent_window_span_days integer, average_label text, date_range_label text, category_breakdown jsonb)
language plpgsql stable security invoker set search_path = '' set extra_float_digits = 1 as $$
declare
  checked bigint := budget_history_private.validate_query(p_expected_revision,null,null,null,null,null,null,p_time_zone);
  today date := (p_as_of at time zone p_time_zone)::date;
  anchor timestamptz := budget_history_private.js_local_instant(today::timestamp,p_time_zone);
  month_start date := date_trunc('month',today::timestamp)::date;
  cycle_ids uuid[];
  bucket_kind text;
  bucket_count int;
  breakdown_days int;
  day_step interval := interval '24 hours'; -- JS adds elapsed milliseconds, including across DST.
begin
  if p_range is null or p_range not in ('1W','1M','6M','1Y') or p_as_of is null or not isfinite(p_as_of) then
    raise exception 'invalid insights range' using errcode='22023';
  end if;
  select array_agg(c.id order by c.start_date,c.id) into cycle_ids from (
    select id,start_date from public.budget_cycles where user_id = (select auth.uid())
    order by start_date desc,id desc limit (case p_range when '6M' then 6 when '1Y' then 12 else 0 end)
  ) c;
  bucket_kind := case when p_range='1W' then 'day' when p_range='1M' then 'week'
    when p_range='6M' and cardinality(cycle_ids)=6 then 'cycle' else 'month' end;
  if p_chart_granularity is null or p_chart_granularity not in ('auto',bucket_kind) then
    raise exception 'granularity does not match insights range' using errcode='22023';
  end if;
  bucket_count := case p_range when '1W' then 7 when '1M' then 4 when '6M' then 6 else 12 end;
  breakdown_days := case p_range when '1W' then 7 when '1M' then 30 when '6M' then 180 else 365 end;

  return query
    with buckets as (
      select i,
        case bucket_kind when 'cycle' then cycle_ids[i+1] end as cycle_id,
        case bucket_kind when 'day' then anchor - (6-i)*day_step
          when 'week' then anchor - (27-7*i)*day_step
          when 'month' then budget_history_private.js_local_instant(
            month_start::timestamp + make_interval(months=>i+1-bucket_count),p_time_zone)
        end as starts,
        case bucket_kind when 'day' then anchor - (5-i)*day_step
          when 'week' then anchor - (20-7*i)*day_step
          when 'month' then budget_history_private.js_local_instant(
            month_start::timestamp + make_interval(months=>i+2-bucket_count) - interval '1 millisecond',p_time_zone)
            + interval '1 millisecond'
        end as ends
      from generate_series(0,bucket_count-1) i
    ), points as (
      select b.i,
        case bucket_kind when 'cycle' then to_char((c.start_date::timestamp at time zone 'UTC') at time zone p_time_zone,'Mon')
          when 'day' then to_char(b.starts at time zone p_time_zone,'Dy')
          when 'week' then to_char((b.ends-day_step) at time zone p_time_zone,'Mon FMDD')
          else to_char(b.starts at time zone p_time_zone,'Mon') end as label,
        (select coalesce(budget_history_private.mobile_sum(
          budget_history_private.mobile_amount(t.amount) order by t.occurred_at desc,t.id),0) from public.budget_transactions t
          where t.user_id=(select auth.uid()) and (t.cycle_id=b.cycle_id or (t.occurred_at>=b.starts and t.occurred_at<b.ends))) as amount
      from buckets b left join public.budget_cycles c on c.id=b.cycle_id and c.user_id=(select auth.uid())
    ), chart as (
      select jsonb_agg(label order by i) as labels, jsonb_agg(amount order by i) as vals,
        budget_history_private.mobile_sum(amount order by i) as total,
        greatest(1,max(amount)) as peak from points
    ), breakdown_rows as (
      select t.id,t.occurred_at,budget_history_private.mobile_amount(t.amount) as amount,
        case when t.debt_id is not null then 'Debt Payment' else coalesce(c.name,'Uncategorized') end as name,
        coalesce(t.category_id::text,case when t.debt_id is not null then '__debt__' else 'uncategorized' end) as category_id,
        case when t.debt_id is not null then 'Receipt' else c.icon end as icon
      from public.budget_transactions t
      left join public.budget_categories c on c.id=t.category_id and c.user_id=t.user_id
      where t.user_id=(select auth.uid()) and case when cycle_ids is not null then t.cycle_id=any(cycle_ids)
        else t.occurred_at >= anchor-(breakdown_days-1)*day_step and t.occurred_at < anchor+day_step end
    ), grouped as (
      -- JS trim includes the ECMAScript whitespace/line terminators beyond ASCII space.
      select *, lower(btrim(name, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') collate pg_catalog."und-x-icu") as name_key
      from breakdown_rows
    ), summaries as (
      select distinct on (name_key) name,category_id,icon,id,occurred_at,
        budget_history_private.mobile_sum(amount) over ledger as amount,
        count(*) over ledger as n
      from grouped window ledger as (partition by name_key order by occurred_at desc,id
        rows between unbounded preceding and unbounded following)
      order by name_key,occurred_at desc,id
    ), ordered as (
      select *, row_number() over (order by occurred_at desc,id)-1 as color_index from summaries
    )
    select checked,bucket_kind,jsonb_build_object('labels',chart.labels,'values',chart.vals,
      'maxValue',chart.peak,'avgValue',chart.total/bucket_count),chart.total::text::numeric,
      case when bucket_kind='cycle' then (
        select greatest(1,1+round(extract(epoch from (
          budget_history_private.js_local_instant(((last_c.end_date::timestamp at time zone 'UTC') at time zone p_time_zone)::date::timestamp,p_time_zone) -
          budget_history_private.js_local_instant(((first_c.start_date::timestamp at time zone 'UTC') at time zone p_time_zone)::date::timestamp,p_time_zone)
        ))/86400)::int)
        from public.budget_cycles first_c,public.budget_cycles last_c
        where first_c.id=cycle_ids[1] and last_c.id=cycle_ids[bucket_count]
          and first_c.user_id=(select auth.uid()) and last_c.user_id=(select auth.uid()))
        when bucket_kind='month' then (month_start + interval '1 month')::date
          - (month_start + make_interval(months=>1-bucket_count))::date
        when bucket_kind='week' then 28 else 7 end,
      'avg. per '||bucket_kind,
      case when bucket_kind in ('day','week') then
        to_char((anchor - (case bucket_kind when 'day' then 6 else 27 end)*day_step) at time zone p_time_zone,'Mon FMDD')
        ||' - '||to_char(today,'Mon FMDD')
        else (chart.labels->>0)||' - '||(chart.labels->>-1) end,
      coalesce((select jsonb_agg(jsonb_build_object('name',s.name,'categoryId',s.category_id,'icon',s.icon,
        'colorIndex',s.color_index,'amount',s.amount,'count',s.n,'percent',coalesce(s.amount/nullif(chart.total,0),0))
        order by s.amount desc,s.color_index) from ordered s),'[]')
    from chart;
end;
$$;

-- Single-column historical FKs can point across owners. Referential actions
-- bypass RLS. Inspect only direct references to the parent being deleted; the
-- same BEFORE trigger visits each same-owner descendant during a cascade.
-- The parent DELETE already has an exclusive tuple lock (new FK links need a
-- conflicting key-share lock). Lock existing dependents before inspecting
-- ownership so concurrent edits cannot change a checked row behind the guard.
create function budget_history_private.guard_budget_parent_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  dependency record;
  mixed_owners boolean;
begin
  for dependency in select refs.relation,refs.column_name from (values
    ('budget_categories','budget_categories','parent_id'),('budget_categories','budget_transactions','category_id'),
    ('budget_categories','debts','category_id'),('budget_categories','recurring_expenses','category_id'),
    ('budget_categories','spending_patterns','category_id'),
    ('budget_cycles','budget_categories','cycle_id'),('budget_cycles','budget_transactions','cycle_id'),
    ('budget_cycles','debts','source_cycle_id'),('budget_cycles','spending_patterns','cycle_id'),
    ('budget_cycles','budget_adjustments_log','cycle_id'),('budget_cycles','user_activity_log','cycle_id'),
    ('budget_cycles','vault_deposits','source_cycle_id'),('budget_cycles','ai_analysis_cache','cycle_id')
  ) as refs(parent_table,relation,column_name) where refs.parent_table=tg_table_name loop
    execute format('with dependents as materialized (
        select user_id from public.%I where %I=$1 for share
      ) select bool_or(user_id is distinct from $2) from dependents',
      dependency.relation,dependency.column_name)
      into mixed_owners using old.id,old.user_id;
    if mixed_owners then
      if tg_table_name='budget_categories' then
        raise exception 'category deletion would affect another owner' using errcode='23503';
      else
        raise exception 'cycle deletion would affect another owner' using errcode='23503';
      end if;
    end if;
  end loop;
  return old;
end;
$$;
revoke all on function budget_history_private.guard_budget_parent_delete() from public,anon,authenticated,service_role;
create trigger budget_history_guard_category_delete before delete on public.budget_categories
  for each row execute function budget_history_private.guard_budget_parent_delete();
create trigger budget_history_guard_cycle_delete before delete on public.budget_cycles
  for each row execute function budget_history_private.guard_budget_parent_delete();

-- Legacy client writers may still issue direct DML while the receipt-aware
-- adapter rolls out. Keep single-column FKs tenant-local on every supported
-- write path; the definer reads only the referenced owner and the caller's
-- existing RLS still governs the row being changed.
create function budget_history_private.validate_reference_owners() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  reference_index integer;
  reference_column text;
  reference_id uuid;
  reference_owner uuid;
  row_data jsonb := to_jsonb(new);
  old_data jsonb;
begin
  if tg_nargs % 2 <> 0 then raise exception 'invalid owner-reference trigger configuration'; end if;
  if tg_op='UPDATE' then old_data := to_jsonb(old); end if;
  for reference_index in 0..(tg_nargs / 2 - 1) loop
    reference_column := tg_argv[reference_index * 2];
    if tg_op='UPDATE' and new.user_id is not distinct from old.user_id
       and row_data->>reference_column is not distinct from old_data->>reference_column then
      continue;
    end if;
    reference_id := nullif(row_data->>reference_column, '')::uuid;
    if reference_id is null then continue; end if;
    reference_owner := null;
    execute format('select user_id from public.%I where id=$1 for share',
      tg_argv[reference_index * 2 + 1]) into reference_owner using reference_id;
    if reference_owner is distinct from new.user_id then
      raise exception 'budget relation must reference a record owned by the same user' using errcode='23503';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function budget_history_private.validate_reference_owners() from public,anon,authenticated,service_role;

create trigger budget_history_categories_owner_refs before insert or update of user_id,cycle_id,parent_id
  on public.budget_categories for each row execute function budget_history_private.validate_reference_owners(
    'cycle_id','budget_cycles','parent_id','budget_categories');
create trigger budget_history_transactions_owner_refs before insert or update of user_id,cycle_id,category_id,debt_id
  on public.budget_transactions for each row execute function budget_history_private.validate_reference_owners(
    'cycle_id','budget_cycles','category_id','budget_categories','debt_id','debts');
create trigger budget_history_debts_owner_refs before insert or update of user_id,category_id,source_cycle_id
  on public.debts for each row execute function budget_history_private.validate_reference_owners(
    'category_id','budget_categories','source_cycle_id','budget_cycles');
create trigger budget_history_recurring_owner_refs before insert or update of user_id,category_id
  on public.recurring_expenses for each row execute function budget_history_private.validate_reference_owners(
    'category_id','budget_categories');
create trigger budget_history_patterns_owner_refs before insert or update of user_id,category_id,cycle_id
  on public.spending_patterns for each row execute function budget_history_private.validate_reference_owners(
    'category_id','budget_categories','cycle_id','budget_cycles');
create trigger budget_history_adjustments_owner_refs before insert or update of user_id,cycle_id
  on public.budget_adjustments_log for each row execute function budget_history_private.validate_reference_owners(
    'cycle_id','budget_cycles');
create trigger budget_history_activity_owner_refs before insert or update of user_id,cycle_id
  on public.user_activity_log for each row execute function budget_history_private.validate_reference_owners(
    'cycle_id','budget_cycles');
create trigger budget_history_vault_owner_refs before insert or update of user_id,source_cycle_id
  on public.vault_deposits for each row execute function budget_history_private.validate_reference_owners(
    'source_cycle_id','budget_cycles');

create function budget_history_private.validate_transaction_amount() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.amount is null or new.amount::text in ('NaN','Infinity','-Infinity')
     or not pg_input_is_valid(new.amount::text,'pg_catalog.float8') then
    raise exception 'transaction amount must be finite' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function budget_history_private.validate_transaction_amount() from public,anon,authenticated,service_role;
create trigger budget_history_transaction_amount_finite before insert or update of amount
  on public.budget_transactions for each row execute function budget_history_private.validate_transaction_amount();

-- The insert-only private view is the command boundary. Its creator grants
-- access to the base INSERT only. The mandatory BEFORE trigger runs the actual
-- budget DML as the caller, under the existing transaction/category/debt RLS.
create table public.budget_mutation_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  intent_uuid uuid not null,
  entity text not null,
  operation text not null,
  record_id uuid not null,
  request_payload jsonb check (request_payload is null), -- cleared before storage
  payload_hash bytea not null,
  outcome text not null check (outcome in ('applied','not_found')),
  revision bigint not null check (revision >= 0),
  primary key (user_id,intent_uuid)
);
alter table public.budget_mutation_receipts enable row level security;
create policy budget_receipts_read_own on public.budget_mutation_receipts
  for select to authenticated using (user_id=(select auth.uid()));
revoke all on public.budget_mutation_receipts from public, anon, authenticated, service_role;
grant select on public.budget_mutation_receipts to authenticated;

create view budget_history_private.mutation_requests as
  select intent_uuid,entity,operation,record_id,request_payload from public.budget_mutation_receipts;
revoke all on budget_history_private.mutation_requests from public, anon, authenticated, service_role;
grant insert on budget_history_private.mutation_requests to authenticated;

create function budget_history_private.process_mutation_request() returns trigger
language plpgsql volatile security invoker set search_path = '' as $$
declare
  prior_hash bytea;
  payload jsonb := new.request_payload;
  target_table text;
  allowed text[];
  columns_sql text;
  values_sql text;
  assignments_sql text;
  conflict_sql text := '';
  affected bigint;
  target_exists boolean;
  reference_error text;
begin
  new.user_id := auth.uid();
  if new.user_id is null then raise exception 'authentication required' using errcode='42501'; end if;
  if new.intent_uuid is null or new.record_id is null or new.entity is null or new.entity not in ('transaction','category')
    or new.operation is null or new.operation not in ('create','update','delete') or jsonb_typeof(payload) is distinct from 'object' then
    raise exception 'invalid budget mutation' using errcode='22023';
  end if;
  if (payload ? 'user_id' and (payload->>'user_id')::uuid is distinct from new.user_id)
    or (payload ? 'id' and (payload->>'id')::uuid is distinct from new.record_id) then
    raise exception 'mutation identity mismatch' using errcode='22023';
  end if;
  -- Strip insignificant numeric zeroes before hashing; JSONB already normalizes key order.
  select coalesce(jsonb_object_agg(k,case when jsonb_typeof(v)='number'
      then to_jsonb(trim_scale(v::numeric)) else v end),'{}') into payload from jsonb_each(payload) entry(k,v);
  new.payload_hash := sha256(convert_to(jsonb_build_array(new.entity,new.operation,new.record_id,payload)::text,'UTF8'));
  new.request_payload := null;
  payload := payload - 'id' - 'user_id';
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text||':'||new.intent_uuid::text,0));
  select r.payload_hash into prior_hash from public.budget_mutation_receipts r
    where r.user_id=new.user_id and r.intent_uuid=new.intent_uuid;
  if found then
    if prior_hash <> new.payload_hash then raise exception 'budget mutation intent conflict' using errcode='22023'; end if;
    return null; -- immutable receipt already exists, even if the target changed or disappeared
  end if;

  if new.entity='transaction' then
    if (payload->>'amount')::numeric in ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric)
      or not pg_input_is_valid(payload->>'amount','pg_catalog.float8') then
      raise exception 'transaction amount must be finite' using errcode='22023';
    end if;
    target_table := 'budget_transactions';
    allowed := array['cycle_id','bucket','category_id','amount','note','occurred_at','source','debt_id','created_at'];
  else
    target_table := 'budget_categories';
    allowed := array['cycle_id','bucket','name','limit_amount','is_custom','parent_id','sort_order',
      'suggested_limit','is_archived','manual_override','icon','created_at','updated_at'];
  end if;
  if (payload - allowed) <> '{}' or (new.operation='delete' and payload <> '{}')
    or (new.operation<>'delete' and payload='{}') then
    raise exception 'invalid budget mutation fields' using errcode='22023';
  end if;
  -- A queued edit can outlive both its target and its referenced category or
  -- cycle. Record the terminal result before validating those references.
  -- Leave the row unlocked so parent-reference locks retain their existing
  -- order relative to the later UPDATE. target_table is selected above from
  -- the two allowed entities, and identity values stay bound.
  if new.operation='update' then
    execute format('select exists(select 1 from public.%I where id=$1 and user_id=$2)',target_table)
      into target_exists using new.record_id,new.user_id;
    if not target_exists then
      new.outcome := 'not_found';
      new.revision := public.read_budget_history_revision();
      return new;
    end if;
  end if;
  -- The legacy schema has single-column FKs. Check owner as well as the ID,
  -- and retain a row lock through the write to exclude concurrent owner changes.
  if (payload->>'cycle_id') is not null then
    perform 1 from public.budget_cycles where id=(payload->>'cycle_id')::uuid and user_id=new.user_id for share;
    if not found then reference_error := 'unknown budget cycle'; end if;
  end if;
  if reference_error is null and coalesce(payload->>'category_id',payload->>'parent_id') is not null then
    perform 1 from public.budget_categories where id=coalesce(payload->>'category_id',payload->>'parent_id')::uuid
      and user_id=new.user_id for share;
    if not found then reference_error := 'unknown budget category'; end if;
  end if;
  if reference_error is null and (payload->>'debt_id') is not null then
    perform 1 from public.debts where id=(payload->>'debt_id')::uuid and user_id=new.user_id for share;
    if not found then reference_error := 'unknown budget debt'; end if;
  end if;
  if reference_error is not null then
    if new.operation='update' then
      execute format('select exists(select 1 from public.%I where id=$1 and user_id=$2)',target_table)
        into target_exists using new.record_id,new.user_id;
      if not target_exists then
        new.outcome := 'not_found';
        new.revision := public.read_budget_history_revision();
        return new;
      end if;
    end if;
    raise exception '%', reference_error using errcode='22023';
  end if;

  if new.operation='delete' then
    execute format('delete from public.%I where id=$1 and user_id=$2',target_table) using new.record_id,new.user_id;
  else
    -- Only allowlisted column names enter SQL, and JSON values stay bound.
    -- Omitted fields retain database defaults on insert and current values on
    -- conflict/update. JSON null deliberately clears nullable columns.
    select string_agg(format('%I',k),', ' order by k), string_agg(format('p.%I',k),', ' order by k),
      string_agg(format('%1$I = %2$s.%1$I',k,case new.operation when 'create' then 'excluded' else 'p' end),', ' order by k)
      into columns_sql,values_sql,assignments_sql from jsonb_object_keys(payload) keys(k);
    if new.operation='create' then
      -- D5 queues use deterministic row IDs with upsert semantics.
      conflict_sql := ' on conflict (id) do update set '||assignments_sql||' where target.user_id=$3';
      execute format('insert into public.%1$I as target (id,user_id,%2$s)
        select $2,$3,%3$s from jsonb_populate_record(null::public.%1$I,$1) p',target_table,columns_sql,values_sql)
        ||conflict_sql using payload,new.record_id,new.user_id;
    else
      execute format('update public.%1$I as target set %2$s from jsonb_populate_record(null::public.%1$I,$1) p
        where target.id=$2 and target.user_id=$3',target_table,assignments_sql) using payload,new.record_id,new.user_id;
    end if;
  end if;
  get diagnostics affected = row_count;
  new.outcome := case affected when 1 then 'applied' else 'not_found' end;
  new.revision := public.read_budget_history_revision();
  return new;
end;
$$;
revoke all on function budget_history_private.process_mutation_request() from public, anon, authenticated, service_role;
create trigger process_budget_mutation before insert on public.budget_mutation_receipts
  for each row execute function budget_history_private.process_mutation_request();

create function public.read_budget_mutation_receipt(p_intent_uuid uuid)
returns table (intent_uuid uuid,outcome text,record_id uuid,revision bigint)
language sql stable security invoker set search_path = '' as $$
  select r.intent_uuid,r.outcome,r.record_id,r.revision from public.budget_mutation_receipts r
    where r.user_id=(select auth.uid()) and r.intent_uuid=p_intent_uuid
$$;

create function public.apply_budget_mutation(p_intent_uuid uuid,p_entity text,p_operation text,p_record_id uuid,p_payload jsonb)
returns table (intent_uuid uuid,outcome text,record_id uuid,revision bigint)
language plpgsql volatile security invoker set search_path = '' as $$
begin
  insert into budget_history_private.mutation_requests(intent_uuid,entity,operation,record_id,request_payload)
    values(p_intent_uuid,p_entity,p_operation,p_record_id,p_payload);
  return query select * from public.read_budget_mutation_receipt(p_intent_uuid);
end;
$$;

revoke all on function public.read_budget_cycle_totals(uuid[],bigint),
  public.read_budget_month_totals(date,bigint,text,text,text),public.read_budget_insights(text,text,bigint,text,timestamptz),
  public.read_budget_mutation_receipt(uuid),public.apply_budget_mutation(uuid,text,text,uuid,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.read_budget_cycle_totals(uuid[],bigint),
  public.read_budget_month_totals(date,bigint,text,text,text),public.read_budget_insights(text,text,bigint,text,timestamptz),
  public.read_budget_mutation_receipt(uuid),public.apply_budget_mutation(uuid,text,text,uuid,jsonb) to authenticated;
