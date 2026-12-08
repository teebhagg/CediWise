begin;

-- The original table-level CHECK from the legacy import migration remained
-- active alongside the expanded parse_status_check. It rejected structured
-- RPC states such as processing before the new check could allow them.
alter table public.sms_import_logs
  drop constraint if exists sms_import_logs_check;

-- Preserve the original invariant that a completed parsed row always points
-- at its transaction, independently of the allowed status list.
alter table public.sms_import_logs
  drop constraint if exists sms_import_logs_parsed_requires_transaction_check;
alter table public.sms_import_logs
  add constraint sms_import_logs_parsed_requires_transaction_check
  check (parse_status <> 'parsed' or budget_transaction_id is not null);

commit;
