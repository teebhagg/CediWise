-- Keep only identifiers required to match legacy imports to reversal alerts.
-- Provider, outcome, capture method, dedupe key, and linked transactions already
-- have dedicated columns; duplicate parser details are unnecessary retention.

begin;

create or replace function public.minimize_sms_import_log_metadata()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.sender := null;

  if new.parsed is not null then
    if jsonb_typeof(new.parsed) = 'object' then
      new.parsed := jsonb_strip_nulls(jsonb_build_object(
        'txId', new.parsed->'txId',
        'reference', new.parsed->'reference'
      ));
    else
      new.parsed := null;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists sms_import_logs_z_minimize_metadata on public.sms_import_logs;
create trigger sms_import_logs_z_minimize_metadata
before insert or update of sender, parsed on public.sms_import_logs
for each row
execute function public.minimize_sms_import_log_metadata();

-- The quota trigger consumes captureMethod first; this later-named trigger
-- removes all parser details except the two reversal lookup identifiers.
update public.sms_import_logs
set sender = null,
    parsed = parsed
where sender is not null or parsed is not null;

alter table public.sms_import_logs
  add constraint sms_import_logs_sender_is_null
  check (sender is null)
  not valid;

alter table public.sms_import_logs
  validate constraint sms_import_logs_sender_is_null;

alter table public.sms_import_logs
  add constraint sms_import_logs_parsed_metadata_minimal
  check (
    parsed is null or (
      jsonb_typeof(parsed) = 'object'
      and parsed - array['txId', 'reference']::text[] = '{}'::jsonb
    )
  )
  not valid;

alter table public.sms_import_logs
  validate constraint sms_import_logs_parsed_metadata_minimal;

comment on column public.sms_import_logs.sender is
  'Deprecated for schema compatibility. Sender labels are not retained; provider is stored separately.';

comment on column public.sms_import_logs.parsed is
  'Minimal reversal lookup metadata only: txId and reference. Other parsed details are not retained in the import log.';

commit;
