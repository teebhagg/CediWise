-- MoMo SMS bodies are parsed in memory and must not be retained in import logs.
-- Keep the nullable column for compatibility with existing readers, but make
-- NULL the database-enforced value for all current and future writers.

begin;

update public.sms_import_logs
set raw_message = null
where raw_message is not null;

alter table public.sms_import_logs
  add constraint sms_import_logs_raw_message_is_null
  check (raw_message is null)
  not valid;

alter table public.sms_import_logs
  validate constraint sms_import_logs_raw_message_is_null;

comment on column public.sms_import_logs.raw_message is
  'Deprecated for schema compatibility. SMS bodies are parsed in memory and must not be persisted.';

comment on table public.sms_import_logs is
  'MoMo SMS import metadata and dedupe outcomes; raw SMS bodies are not retained. Import logs are purged after 180 days.';

commit;
