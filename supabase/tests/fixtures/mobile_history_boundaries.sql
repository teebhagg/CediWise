-- Additive local-only pagination fixtures for the CediWise mobile app.
-- Run only with: docker exec -i supabase_db_CediWise psql -U postgres -d postgres < this-file
-- This script never updates or deletes existing rows.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
  IF current_database() <> 'postgres' THEN
    RAISE EXCEPTION 'Refusing fixture seed: expected the local Supabase postgres database';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM supabase_migrations.schema_migrations
    WHERE version::text = '99999999999999'
  ) THEN
    RAISE EXCEPTION 'Refusing fixture seed: Docker-local schema marker is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM auth.users WHERE email = 'reports-admin@example.com'
  ) THEN
    RAISE EXCEPTION 'Refusing fixture seed: synthetic local QA owner is missing';
  END IF;
END;
$guard$;

WITH qa_owner AS (
  SELECT id FROM auth.users WHERE email = 'reports-admin@example.com'
),
fixture_cycle AS (
  INSERT INTO public.budget_cycles (
    id, user_id, start_date, end_date, payday_day, needs_pct, wants_pct, savings_pct
  )
  SELECT
    'c0f3e6f0-6d86-4f8c-b8b0-61b9b69b9981'::uuid,
    qa_owner.id,
    DATE '2026-11-01',
    DATE '2026-11-30',
    1,
    0.50,
    0.30,
    0.20
  FROM qa_owner
  ON CONFLICT (id) DO NOTHING
  RETURNING id, user_id
)
INSERT INTO public.budget_transactions (
  id, user_id, cycle_id, bucket, category_id, amount, note, occurred_at, source
)
SELECT
  md5('cediwise-mobile-qa-budget-' || boundary.size || '-' || item.n)::uuid,
  qa_owner.id,
  COALESCE(fixture_cycle.id, existing_cycle.id),
  CASE item.n % 3 WHEN 0 THEN 'needs' WHEN 1 THEN 'wants' ELSE 'savings' END,
  NULL,
  1.00,
  'QA-BOUNDARY-' || boundary.size || '-' || lpad(item.n::text, 3, '0'),
  TIMESTAMPTZ '2026-11-25 12:00:00+00',
  'manual'
FROM qa_owner
CROSS JOIN (VALUES (499), (500), (501)) AS boundary(size)
CROSS JOIN LATERAL generate_series(1, boundary.size) AS item(n)
LEFT JOIN fixture_cycle ON fixture_cycle.user_id = qa_owner.id
LEFT JOIN LATERAL (
  SELECT id
  FROM public.budget_cycles
  WHERE user_id = qa_owner.id
  ORDER BY start_date DESC, id DESC
  LIMIT 1
) AS existing_cycle ON TRUE
WHERE COALESCE(fixture_cycle.id, existing_cycle.id) IS NOT NULL
ON CONFLICT (id) DO NOTHING;

WITH qa_owner AS (
  SELECT id FROM auth.users WHERE email = 'reports-admin@example.com'
)
INSERT INTO public.sme_transactions (
  id, user_id, type, amount, description, category, transaction_date,
  payment_method, vat_applicable, vat_amount, notes
)
SELECT
  md5('cediwise-mobile-qa-sme-' || boundary.size || '-' || item.n)::uuid,
  qa_owner.id,
  CASE WHEN item.n % 4 = 0 THEN 'income' ELSE 'expense' END,
  10.00,
  'QA boundary ' || boundary.size || ' record ' || lpad(item.n::text, 3, '0'),
  CASE WHEN item.n % 4 = 0 THEN 'Sales' ELSE 'Operating expenses' END,
  DATE '2026-11-25',
  CASE item.n % 3 WHEN 0 THEN 'cash' WHEN 1 THEN 'momo' ELSE 'bank' END,
  false,
  0,
  'QA-BOUNDARY-' || boundary.size
FROM qa_owner
CROSS JOIN (VALUES (499), (500), (501)) AS boundary(size)
CROSS JOIN LATERAL generate_series(1, boundary.size) AS item(n)
ON CONFLICT (id) DO NOTHING;

DO $verify$
DECLARE
  budget_count integer;
  sme_count integer;
BEGIN
  SELECT count(*) INTO budget_count
  FROM public.budget_transactions tx
  JOIN auth.users u ON u.id = tx.user_id
  WHERE u.email = 'reports-admin@example.com'
    AND tx.note LIKE 'QA-BOUNDARY-%';

  SELECT count(*) INTO sme_count
  FROM public.sme_transactions tx
  JOIN auth.users u ON u.id = tx.user_id
  WHERE u.email = 'reports-admin@example.com'
    AND tx.notes LIKE 'QA-BOUNDARY-%';

  IF budget_count < 1500 OR sme_count < 1500 THEN
    RAISE EXCEPTION 'Fixture verification failed: budget %, SME %', budget_count, sme_count;
  END IF;
END;
$verify$;

COMMIT;
