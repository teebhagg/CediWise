begin;

select plan(7);

insert into auth.users (id, aud, role, email, encrypted_password)
values (
  '00000000-0000-0000-0000-000000000057',
  'authenticated',
  'authenticated',
  'sms-import-constraint-test@example.invalid',
  ''
);

select lives_ok(
  $$insert into public.sms_import_logs (user_id, raw_message, parse_status, dedupe_key)
    values ('00000000-0000-0000-0000-000000000057', null, 'processing', 'constraint-test-processing')$$,
  'structured import processing status is accepted'
);

select lives_ok(
  $$insert into public.sms_import_logs (user_id, raw_message, parse_status, dedupe_key)
    values ('00000000-0000-0000-0000-000000000057', null, 'retryable', 'constraint-test-retryable')$$,
  'retryable status is accepted'
);

select throws_ok(
  $$insert into public.sms_import_logs (user_id, raw_message, parse_status, dedupe_key)
    values ('00000000-0000-0000-0000-000000000057', 'raw SMS body must not persist', 'skipped', 'constraint-test-raw-body')$$,
  '23514',
  null,
  'raw SMS bodies are rejected by the database'
);

select lives_ok(
  $$insert into public.sms_import_logs (user_id, sender, raw_message, parse_status, parsed, dedupe_key)
    values (
      '00000000-0000-0000-0000-000000000057',
      '0240000000',
      null,
      'skipped',
      '{"captureMethod":"automatic","txId":"fixture-tx-123","reference":"fixture-ref-456","counterparty":"PRIVATE NAME","balanceAfter":300.50,"amount":25}'::jsonb,
      'constraint-test-minimal-metadata'
    )$$,
  'SMS import log accepts input that is minimized before constraints are checked'
);

select is(
  (
    select jsonb_build_object(
      'sender', sender,
      'parsed', parsed,
      'capture_method', capture_method
    )
    from public.sms_import_logs
    where user_id = '00000000-0000-0000-0000-000000000057'
      and dedupe_key = 'constraint-test-minimal-metadata'
  ),
  jsonb_build_object(
    'sender', null,
    'parsed', '{"txId":"fixture-tx-123","reference":"fixture-ref-456"}'::jsonb,
    'capture_method', 'automatic'
  ),
  'stored metadata retains only reversal identifiers and dedicated capture method'
);

select throws_ok(
  $$insert into public.sms_import_logs (user_id, raw_message, parse_status, dedupe_key)
    values ('00000000-0000-0000-0000-000000000057', null, 'unsupported_status', 'constraint-test-invalid')$$,
  '23514',
  null,
  'unknown import statuses remain rejected'
);

select throws_ok(
  $$insert into public.sms_import_logs (user_id, raw_message, parse_status, dedupe_key)
    values ('00000000-0000-0000-0000-000000000057', null, 'parsed', 'constraint-test-missing-transaction')$$,
  '23514',
  null,
  'parsed logs still require a linked budget transaction'
);

select * from finish();
rollback;
