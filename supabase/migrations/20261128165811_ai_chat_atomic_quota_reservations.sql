begin;

create table public.ai_chat_usage_reservations (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  status text not null default 'reserved' check (status in ('reserved', 'completed', 'released')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index ai_chat_usage_reservations_user_date_idx
  on public.ai_chat_usage_reservations (user_id, usage_date, status);

alter table public.ai_chat_usage_reservations enable row level security;
revoke all on table public.ai_chat_usage_reservations from public, anon, authenticated;
grant all on table public.ai_chat_usage_reservations to service_role;

-- The client can view its count but all usage writes go through server RPCs.
revoke all on table public.ai_chat_usage_daily from public, anon, authenticated;
grant select on table public.ai_chat_usage_daily to authenticated;
grant all on table public.ai_chat_usage_daily to service_role;

create or replace function public.reserve_ai_chat_message(
  p_user_id uuid,
  p_usage_date date,
  p_timezone text,
  p_limit integer,
  p_request_id uuid
)
returns table (allowed boolean, used integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_used integer := 0;
begin
  if p_user_id is null or p_usage_date is null or p_request_id is null or p_limit < 1 then
    raise exception using errcode = '22023', message = 'invalid_ai_chat_reservation';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ai-chat-quota:' || p_user_id::text || ':' || p_usage_date::text, 0)
  );

  select coalesce(usage.message_count, 0) into current_used
  from public.ai_chat_usage_daily usage
  where usage.user_id = p_user_id and usage.usage_date = p_usage_date;
  current_used := coalesce(current_used, 0);
  if current_used >= p_limit then
    return query select false, current_used;
    return;
  end if;

  insert into public.ai_chat_usage_daily as existing_usage (user_id, usage_date, message_count, timezone, updated_at)
  values (p_user_id, p_usage_date, 1, coalesce(nullif(p_timezone, ''), 'Africa/Accra'), now())
  on conflict (user_id, usage_date) do update
    set message_count = existing_usage.message_count + 1,
        timezone = excluded.timezone,
        updated_at = now();

  insert into public.ai_chat_usage_reservations (id, user_id, usage_date)
  values (p_request_id, p_user_id, p_usage_date);

  return query select true, current_used + 1;
end;
$$;

create or replace function public.complete_ai_chat_message(p_request_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with completed as (
    update public.ai_chat_usage_reservations
    set status = 'completed', updated_at = now()
    where id = p_request_id and status = 'reserved'
    returning id
  )
  select exists(select 1 from completed);
$$;

create or replace function public.release_ai_chat_message(p_request_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  reservation_user_id uuid;
  reservation_date date;
  did_release boolean := false;
begin
  select reservation.user_id, reservation.usage_date
    into reservation_user_id, reservation_date
  from public.ai_chat_usage_reservations reservation
  where reservation.id = p_request_id and reservation.status = 'reserved';
  if not found then return false; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ai-chat-quota:' || reservation_user_id::text || ':' || reservation_date::text, 0)
  );

  update public.ai_chat_usage_reservations
    set status = 'released', updated_at = now()
  where id = p_request_id and status = 'reserved';
  did_release := found;
  if did_release then
    update public.ai_chat_usage_daily
      set message_count = greatest(0, message_count - 1), updated_at = now()
    where user_id = reservation_user_id and usage_date = reservation_date;
  end if;
  return did_release;
end;
$$;

revoke all on function public.reserve_ai_chat_message(uuid, date, text, integer, uuid) from public, anon, authenticated;
revoke all on function public.complete_ai_chat_message(uuid) from public, anon, authenticated;
revoke all on function public.release_ai_chat_message(uuid) from public, anon, authenticated;
grant execute on function public.reserve_ai_chat_message(uuid, date, text, integer, uuid) to service_role;
grant execute on function public.complete_ai_chat_message(uuid) to service_role;
grant execute on function public.release_ai_chat_message(uuid) to service_role;

comment on table public.ai_chat_usage_reservations is
  'Server-only per-request AI quota reservations; serialized against daily limits to prevent concurrent requests from exceeding a tier allowance.';

commit;
