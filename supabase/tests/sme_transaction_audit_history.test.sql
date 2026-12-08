BEGIN;

SELECT plan(14);

INSERT INTO auth.users (id, aud, role, email, encrypted_password)
VALUES
  ('00000000-0000-0000-0000-000000000921', 'authenticated', 'authenticated', 'sme-audit-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000922', 'authenticated', 'authenticated', 'sme-audit-b@example.invalid', '');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000921', true);

SELECT lives_ok(
  $$INSERT INTO public.sme_transactions (
      id, user_id, type, amount, description, category, transaction_date,
      vat_applicable, vat_amount
    ) VALUES (
      '00000000-0000-0000-0000-000000000923',
      '00000000-0000-0000-0000-000000000921',
      'income', 125, 'Audit fixture', 'Sales', '2026-11-29', false, 0
    )$$,
  'transaction creation is allowed and audited'
);

SELECT is(
  (SELECT count(*)::integer FROM public.sme_transaction_audit_events
   WHERE transaction_id = '00000000-0000-0000-0000-000000000923' AND action = 'created'),
  1,
  'creation snapshot is visible to its owner'
);

SELECT lives_ok(
  $$INSERT INTO public.sme_transactions (
      id, user_id, type, amount, description, category, transaction_date,
      vat_applicable, vat_amount
    ) VALUES (
      '00000000-0000-0000-0000-000000000923',
      '00000000-0000-0000-0000-000000000921',
      'income', 125, 'Audit fixture replay', 'Sales', '2026-11-29', false, 0
    ) ON CONFLICT (id) DO NOTHING$$,
  'duplicate delivery with a stable ID is a no-op'
);

SELECT is(
  (SELECT count(*)::integer FROM public.sme_transaction_audit_events
   WHERE transaction_id = '00000000-0000-0000-0000-000000000923' AND action = 'created'),
  1,
  'duplicate create does not append another audit event'
);

SELECT lives_ok(
  $$UPDATE public.sme_transactions
      SET amount = 150, audit_reason = 'Corrected receipt total'
    WHERE id = '00000000-0000-0000-0000-000000000923'$$,
  'a correction with a reason is allowed'
);

SELECT is(
  (SELECT reason FROM public.sme_transaction_audit_events
   WHERE transaction_id = '00000000-0000-0000-0000-000000000923' AND action = 'corrected'),
  'Corrected receipt total',
  'correction reason is retained'
);

SELECT is(
  (SELECT (before_data->>'amount')::numeric FROM public.sme_transaction_audit_events
   WHERE transaction_id = '00000000-0000-0000-0000-000000000923' AND action = 'corrected'),
  125::numeric,
  'correction stores the previous values'
);

SELECT is(
  (SELECT (after_data->>'amount')::numeric FROM public.sme_transaction_audit_events
   WHERE transaction_id = '00000000-0000-0000-0000-000000000923' AND action = 'corrected'),
  150::numeric,
  'correction stores the new values'
);

SELECT is(
  (SELECT audit_reason FROM public.sme_transactions
   WHERE id = '00000000-0000-0000-0000-000000000923'),
  NULL::text,
  'correction reason is not retained on the current transaction'
);

SELECT throws_ok(
  $$UPDATE public.sme_transactions
      SET id = '00000000-0000-0000-0000-000000000924'
    WHERE id = '00000000-0000-0000-0000-000000000923'$$,
  'P0001',
  'SME transaction identity and owner cannot be changed',
  'transaction identity cannot be changed after creation'
);

SELECT throws_ok(
  $$INSERT INTO public.sme_transaction_audit_events (
      user_id, transaction_id, action, reason
    ) VALUES (
      '00000000-0000-0000-0000-000000000921',
      '00000000-0000-0000-0000-000000000923',
      'corrected', 'forged event'
    )$$,
  '42501',
  NULL,
  'authenticated clients cannot write audit events directly'
);

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000922', true);

SELECT is(
  (SELECT count(*)::integer FROM public.sme_transaction_audit_events
   WHERE transaction_id = '00000000-0000-0000-0000-000000000923'),
  0,
  'another account cannot read the audit history'
);

RESET ROLE;

SELECT set_config('request.jwt.claim.sub', '', true);

SELECT lives_ok(
  $$DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-000000000921'$$,
  'account deletion cascades through SME audit history'
);

SELECT is(
  (SELECT count(*)::integer FROM public.sme_transaction_audit_events
   WHERE user_id = '00000000-0000-0000-0000-000000000921'),
  0,
  'audit snapshots are deleted with the account'
);

SELECT * FROM finish();
ROLLBACK;
