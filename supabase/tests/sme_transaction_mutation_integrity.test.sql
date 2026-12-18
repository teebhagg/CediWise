BEGIN;

SELECT plan(35);

INSERT INTO auth.users (id, aud, role, email, encrypted_password)
VALUES
  ('00000000-0000-0000-0000-000000000931', 'authenticated', 'authenticated', 'sme-integrity-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000932', 'authenticated', 'authenticated', 'sme-integrity-b@example.invalid', '');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000931', true);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000934',
    'created', NULL,
    '{"type":"income","amount":125,"description":"Mutation fixture","category":"Sales","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":false,"vat_amount":0,"notes":null}'::jsonb,
    NULL
  )->>'status',
  'applied',
  'the first create operation applies'
);

SELECT throws_ok(
  $$SELECT public.sme_apply_transaction_mutation(
      '00000000-0000-0000-0000-000000000931',
      '00000000-0000-0000-0000-000000000949',
      '00000000-0000-0000-0000-000000000950',
      'created', NULL,
      '{"type":"expense","amount":10.999,"description":"Invalid cents","category":"Supplies","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":true,"vat_amount":0,"notes":null}'::jsonb,
      NULL
    )$$,
  '22003',
  'SME transaction amount must be positive and limited to two decimal places',
  'create rejects fractional-pesewa currency amounts'
);

SELECT throws_ok(
  $$SELECT public.sme_apply_transaction_mutation(
      '00000000-0000-0000-0000-000000000931',
      '00000000-0000-0000-0000-000000000949',
      '00000000-0000-0000-0000-000000000950',
      'created', NULL,
      '{"type":"expense","amount":35184372088832.01,"description":"Unsafe cents","category":"Supplies","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":false,"vat_amount":0,"notes":null}'::jsonb,
      NULL
    )$$,
  '22003',
  'SME transaction amount exceeds the supported cent-precision limit',
  'create rejects amounts whose cents cannot round-trip through JavaScript numbers'
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000947',
    '00000000-0000-0000-0000-000000000948',
    'created', NULL,
    '{"type":"expense","amount":10.99,"description":"VAT create fixture","category":"Supplies","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":true,"vat_amount":0,"notes":null}'::jsonb,
    NULL
  )->>'status',
  'applied',
  'valid cent-precision VAT create applies'
);
SELECT is(
  (SELECT vat_amount FROM public.sme_transactions WHERE id = '00000000-0000-0000-0000-000000000947'),
  1.83::numeric,
  'create derives VAT from the same inclusive-cent formula as corrections'
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000934',
    'created', NULL,
    '{"type":"income","amount":125,"description":"Mutation fixture","category":"Sales","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":false,"vat_amount":0,"notes":null}'::jsonb,
    NULL
  )->>'status',
  'applied',
  'retry returns the original create receipt'
);

SELECT is(
  (SELECT count(*)::integer FROM public.sme_transaction_audit_events
   WHERE transaction_id = '00000000-0000-0000-0000-000000000933' AND action = 'created'),
  1,
  'create retry appends one creation event'
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000935',
    'corrected', 1,
    '{"type":"income","amount":150,"description":"Mutation fixture","category":"Sales","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":true,"vat_amount":0,"notes":null}'::jsonb,
    'Corrected receipt total'
  )->>'status',
  'applied',
  'correction applies against its expected revision'
);
SELECT is(
  (SELECT vat_amount FROM public.sme_transactions WHERE id = '00000000-0000-0000-0000-000000000933'),
  25.00::numeric,
  'correction derives VAT using the create-path inclusive-cent formula'
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000935',
    'corrected', 1,
    '{"type":"income","amount":150,"description":"Mutation fixture","category":"Sales","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":false,"vat_amount":0,"notes":null}'::jsonb,
    'Corrected receipt total'
  )->>'status',
  'applied',
  'lost acknowledgement retry returns the same correction receipt'
);

SELECT is(
  (SELECT revision FROM public.sme_transactions
   WHERE id = '00000000-0000-0000-0000-000000000933'),
  2,
  'correction increments the revision exactly once'
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000936',
    'corrected', 1,
    '{"type":"income","amount":175,"description":"Stale snapshot","category":"Sales","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":false,"vat_amount":0,"notes":null}'::jsonb,
    'Stale correction'
  )->>'status',
  'conflict',
  'stale correction returns a conflict instead of overwriting newer values'
);

UPDATE public.sme_transactions
SET description = 'Concurrent description', vat_applicable = true, vat_amount = 25
WHERE id = '00000000-0000-0000-0000-000000000933';

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000935',
    'corrected', 1,
    '{"type":"income","amount":150,"description":"Mutation fixture","category":"Sales","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":false,"vat_amount":0,"notes":null}'::jsonb,
    'Corrected receipt total'
  )->>'revision',
  '3',
  'a correction receipt retry returns the current revision after a later concurrent change'
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000935',
    'corrected', 1,
    '{"type":"income","amount":150,"description":"Mutation fixture","category":"Sales","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":false,"vat_amount":0,"notes":null}'::jsonb,
    'Corrected receipt total'
  )->>'applied_revision',
  '2',
  'the same receipt preserves its original applied revision for queued successors'
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000960',
    'corrected', 3,
    '{"amount":175,"vat_amount":0}'::jsonb,
    'Correct amount after reviewing saved description'
  )->>'status',
  'applied',
  'a rebased partial correction applies'
);

SELECT is(
  (SELECT description FROM public.sme_transactions
   WHERE id = '00000000-0000-0000-0000-000000000933'),
  'Concurrent description',
  'rebasing a local amount correction preserves the independently changed description'
);

SELECT is(
  (SELECT amount FROM public.sme_transactions
   WHERE id = '00000000-0000-0000-0000-000000000933'),
  175.00::numeric,
  'rebased amount change is applied'
);

SELECT is(
  (SELECT vat_amount FROM public.sme_transactions
   WHERE id = '00000000-0000-0000-0000-000000000933'),
  29.17::numeric,
  'rebased VAT is recalculated from the merged amount and applicability'
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000937',
    'deleted', 1, NULL, NULL
  )->>'status',
  'conflict',
  'stale delete returns a conflict'
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000938',
    'deleted', 4, NULL, NULL
  )->>'status',
  'deleted',
  'delete applies against the current revision'
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000938',
    'deleted', 4, NULL, NULL
  )->>'status',
  'deleted',
  'lost acknowledgement retry returns the delete receipt'
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000933',
    '00000000-0000-0000-0000-000000000939',
    'created', NULL,
    '{"type":"income","amount":125,"description":"Mutation fixture","category":"Sales","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":false,"vat_amount":0,"notes":null}'::jsonb,
    NULL
  )->>'status',
  'already_deleted',
  'a new create operation cannot resurrect a deleted transaction ID'
);

SELECT is(
  (SELECT count(*)::integer FROM public.sme_transactions
   WHERE id = '00000000-0000-0000-0000-000000000933'),
  0,
  'deleted transaction remains absent after create replay'
);

SELECT public.sme_apply_transaction_mutation(
  '00000000-0000-0000-0000-000000000931',
  '00000000-0000-0000-0000-000000000944',
  '00000000-0000-0000-0000-000000000945',
  'created', NULL,
  '{"type":"expense","amount":0.69,"description":"VAT boundary fixture","category":"Supplies","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":true,"vat_amount":0.12,"notes":null}'::jsonb,
  NULL
);
SELECT public.sme_apply_transaction_mutation(
  '00000000-0000-0000-0000-000000000931',
  '00000000-0000-0000-0000-000000000944',
  '00000000-0000-0000-0000-000000000946',
  'corrected', 1,
  '{"amount":0.69,"vat_applicable":true}'::jsonb,
  'Reconcile VAT calculation'
);
SELECT is(
  (SELECT vat_amount FROM public.sme_transactions WHERE id = '00000000-0000-0000-0000-000000000944'),
  0.12::numeric,
  'inclusive VAT correction matches app rounding at the 0.69 pesewa boundary'
);

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000932', true);
SELECT throws_ok(
  $$SELECT public.sme_apply_transaction_mutation(
      '00000000-0000-0000-0000-000000000931',
      '00000000-0000-0000-0000-000000000933',
      '00000000-0000-0000-0000-000000000940',
      'deleted', 2, NULL, NULL
    )$$,
  '42501',
  'SME transaction owner mismatch',
  'another account cannot mutate the ledger'
);

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000931', true);
INSERT INTO public.sme_transactions (
  id, user_id, type, amount, description, category, transaction_date,
  payment_method, vat_applicable, vat_amount, notes
) VALUES (
  '00000000-0000-0000-0000-000000000941',
  '00000000-0000-0000-0000-000000000931',
  'expense', 10.99, 'Legacy committed row', 'Supplies', '2026-11-29',
  'cash', true, 0, NULL
);

SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000941',
    '00000000-0000-0000-0000-000000000942',
    'created', NULL,
    '{"type":"expense","amount":10.99,"description":"Legacy committed row","category":"Supplies","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":true,"vat_amount":0,"notes":null}'::jsonb,
    NULL
  )->>'status',
  'applied',
  'a legacy create with a lost acknowledgement is reconciled against its saved row'
);

SELECT is(
  (SELECT count(*)::integer FROM public.sme_transaction_audit_events
   WHERE transaction_id = '00000000-0000-0000-0000-000000000941' AND action = 'created'),
  1,
  'legacy create reconciliation does not duplicate its creation history'
);

SELECT is(
  (SELECT vat_amount FROM public.sme_transactions WHERE id = '00000000-0000-0000-0000-000000000941'),
  1.83::numeric,
  'legacy VAT create stores server-canonical VAT despite an older client sending zero'
);

RESET ROLE;
ALTER TABLE public.sme_transactions DISABLE TRIGGER sme_transactions_derive_vat_amount;
INSERT INTO public.sme_transactions (
  id, user_id, type, amount, description, category, transaction_date,
  payment_method, vat_applicable, vat_amount, notes
) VALUES (
  '00000000-0000-0000-0000-000000000942',
  '00000000-0000-0000-0000-000000000931', 'expense', 10.99,
  'Legacy pre-trigger row', 'Supplies', '2026-11-29',
  'cash', true, 0, NULL
);
ALTER TABLE public.sme_transactions ENABLE TRIGGER sme_transactions_derive_vat_amount;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000931', true);
SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000942',
    '00000000-0000-0000-0000-000000000943',
    'created', NULL,
    '{"type":"expense","amount":10.99,"description":"Legacy pre-trigger row","category":"Supplies","transaction_date":"2026-11-29","payment_method":"cash","vat_applicable":true,"vat_amount":0,"notes":null}'::jsonb,
    NULL
  )->>'status',
  'applied',
  'pre-trigger row with legacy noncanonical VAT is reconciled as a successful create replay'
);
SELECT is(
  (SELECT vat_amount FROM public.sme_transactions WHERE id = '00000000-0000-0000-0000-000000000942'),
  0::numeric,
  'pre-trigger create replay preserves historical VAT without creating a duplicate'
);

RESET ROLE;
ALTER TABLE public.sme_transactions DISABLE TRIGGER sme_transactions_derive_vat_amount;
INSERT INTO public.sme_transactions (
  id, user_id, type, amount, description, category, transaction_date,
  payment_method, vat_applicable, vat_amount, notes
) VALUES (
  '00000000-0000-0000-0000-000000000957',
  '00000000-0000-0000-0000-000000000931',
  'expense', 10.999, 'Legacy fractional row', 'Supplies', '2026-11-29',
  'cash', true, -2.50, NULL
);
ALTER TABLE public.sme_transactions ENABLE TRIGGER sme_transactions_derive_vat_amount;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000931', true);
SELECT is(
  public.sme_apply_transaction_mutation(
    '00000000-0000-0000-0000-000000000931',
    '00000000-0000-0000-0000-000000000957',
    '00000000-0000-0000-0000-000000000958',
    'corrected', 1,
    '{"description":"Legacy description corrected"}'::jsonb,
    'Correct legacy description'
  )->>'status',
  'applied',
  'description-only correction remains available for a legacy fractional amount'
);
SELECT is(
  (SELECT amount FROM public.sme_transactions WHERE id = '00000000-0000-0000-0000-000000000957'),
  10.999::numeric,
  'description correction preserves the legacy fractional amount'
);
SELECT is(
  (SELECT vat_amount FROM public.sme_transactions WHERE id = '00000000-0000-0000-0000-000000000957'),
  -2.50::numeric,
  'description correction preserves historical VAT credit values'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT is(
  (SELECT count(*)::integer FROM public.sme_transaction_mutation_receipts
   WHERE user_id = '00000000-0000-0000-0000-000000000931'),
  10,
  'create, corrections, delete and legacy reconciliation receipts are retained until account deletion'
);
SELECT is(
  (SELECT count(*)::integer FROM public.sme_transaction_audit_events
   WHERE user_id = '00000000-0000-0000-0000-000000000931'),
  11,
  'create, each correction, delete and legacy create append their expected history events'
);

SELECT * FROM finish();
ROLLBACK;
