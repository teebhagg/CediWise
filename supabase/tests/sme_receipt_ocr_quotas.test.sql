BEGIN;

SELECT plan(15);

INSERT INTO auth.users (id, aud, role, email, encrypted_password)
VALUES
  ('00000000-0000-0000-0000-000000000951', 'authenticated', 'authenticated', 'sme-ocr-trial@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000952', 'authenticated', 'authenticated', 'sme-ocr-paid@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000953', 'authenticated', 'authenticated', 'sme-ocr-budget@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000954', 'authenticated', 'authenticated', 'sme-ocr-provider-cap@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000955', 'authenticated', 'authenticated', 'sme-ocr-expired@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000956', 'authenticated', 'authenticated', 'sme-ocr-stale-reservation@example.invalid', '');
INSERT INTO public.subscriptions (user_id, plan, status, trial_ends_at)
VALUES
  ('00000000-0000-0000-0000-000000000951', 'sme', 'trial', now() + interval '10 days'),
  ('00000000-0000-0000-0000-000000000952', 'sme', 'active', null),
  ('00000000-0000-0000-0000-000000000953', 'budget', 'active', null),
  ('00000000-0000-0000-0000-000000000954', 'sme', 'active', null),
  ('00000000-0000-0000-0000-000000000955', 'sme', 'trial', now() - interval '1 day'),
  ('00000000-0000-0000-0000-000000000956', 'sme', 'active', null);

INSERT INTO public.sme_receipt_ocr_usage (user_id, quota_tier, status, created_at)
SELECT '00000000-0000-0000-0000-000000000956', 'paid', 'reserved',
  (date_trunc('day', now() AT TIME ZONE 'Africa/Accra') + interval '1 second') AT TIME ZONE 'Africa/Accra'
FROM generate_series(1, 5);
INSERT INTO public.sme_receipt_ocr_usage (user_id, quota_tier, status, created_at)
VALUES ('00000000-0000-0000-0000-000000000951', 'trial', 'reserved', now() - interval '1 day');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000951', true);
SELECT throws_ok(
  $$SELECT public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000951')$$,
  '42501', NULL, 'authenticated clients cannot reserve OCR quota directly'
);
SELECT throws_ok(
  $$SELECT * FROM public.sme_receipt_ocr_usage$$,
  '42501', NULL, 'authenticated clients cannot read reservation identifiers'
);
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);

SELECT is(
  public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000951')->>'quota_tier',
  'trial', 'active SME trial receives the trial quota'
);
SELECT lives_ok(
  $$SELECT public.sme_settle_receipt_ocr_quota(
      '00000000-0000-0000-0000-000000000951',
      (SELECT id FROM public.sme_receipt_ocr_usage
       WHERE user_id = '00000000-0000-0000-0000-000000000951' AND status = 'reserved'
       ORDER BY created_at DESC LIMIT 1), false
    )$$,
  'failed provider attempt is recorded as a consumed scan attempt'
);
DO $$
DECLARE
  v_reservation uuid;
BEGIN
  FOR i IN 1..8 LOOP
    v_reservation := (public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000951')->>'reservation_id')::uuid;
    PERFORM public.sme_settle_receipt_ocr_quota('00000000-0000-0000-0000-000000000951', v_reservation, true);
  END LOOP;
END;
$$;
SELECT throws_ok(
  $$SELECT public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000951')$$,
  'P0001', 'receipt_ocr_lifetime_limit_exceeded', 'trial limit counts failed and successful attempts'
);

SELECT is(
  public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000952')->>'daily_limit',
  '5', 'active SME subscription receives the five-attempt daily quota'
);
SELECT lives_ok(
  $$SELECT public.sme_settle_receipt_ocr_quota(
      '00000000-0000-0000-0000-000000000952',
      (SELECT id FROM public.sme_receipt_ocr_usage
       WHERE user_id = '00000000-0000-0000-0000-000000000952' AND status = 'reserved'
       ORDER BY created_at DESC LIMIT 1), true
    )$$,
  'successful attempt is recorded against the paid quota'
);
DO $$
DECLARE
  v_reservation uuid;
BEGIN
  FOR i IN 1..4 LOOP
    v_reservation := (public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000952')->>'reservation_id')::uuid;
    PERFORM public.sme_settle_receipt_ocr_quota('00000000-0000-0000-0000-000000000952', v_reservation, true);
  END LOOP;
END;
$$;
SELECT throws_ok(
  $$SELECT public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000952')$$,
  'P0001', 'receipt_ocr_daily_limit_exceeded', 'paid users cannot exceed five attempts per Africa/Accra day'
);
INSERT INTO public.sme_receipt_ocr_usage (user_id, quota_tier, status, created_at)
SELECT
  '00000000-0000-0000-0000-000000000952', 'paid', 'succeeded',
  date_trunc('month', now() at time zone 'UTC') at time zone 'UTC' + interval '12 hours'
FROM generate_series(1, 25);
SELECT throws_ok(
  $$SELECT public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000952')$$,
  'P0001', 'receipt_ocr_monthly_limit_exceeded', 'paid users cannot exceed thirty attempts per UTC month'
);
SELECT throws_ok(
  $$SELECT public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000953')$$,
  'P0001', 'receipt_ocr_not_available', 'active budget-only subscription is not granted SME OCR access'
);
SELECT throws_ok(
  $$SELECT public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000955')$$,
  'P0001', 'receipt_ocr_not_available', 'expired SME trial is not granted trial quota'
);
SELECT throws_ok(
  $$SELECT public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000956')$$,
  'P0001', 'receipt_ocr_daily_limit_exceeded', 'stale reserved attempts remain charged to the paid daily cap'
);

UPDATE public.sme_receipt_ocr_provider_daily_usage
SET attempt_count = 449
WHERE usage_date = (now() at time zone 'UTC')::date;
INSERT INTO public.sme_receipt_ocr_provider_daily_usage (usage_date, attempt_count)
VALUES ((now() at time zone 'UTC')::date, 449)
ON CONFLICT (usage_date) DO UPDATE SET attempt_count = 449;
SELECT lives_ok(
  $$SELECT public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000954')$$,
  'shared provider cap permits the 450th daily attempt'
);
SELECT throws_ok(
  $$SELECT public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000954')$$,
  'P0001', 'receipt_ocr_provider_daily_limit_exceeded', 'shared provider cap stops requests before the 500 per IP limit'
);

SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT throws_ok(
  $$SELECT public.sme_reserve_receipt_ocr_quota('00000000-0000-0000-0000-000000000952')$$,
  '42501', 'unauthorized', 'function rejects authenticated role even if permission were granted'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
