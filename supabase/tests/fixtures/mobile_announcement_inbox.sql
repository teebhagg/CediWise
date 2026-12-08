-- Additive, idempotent, Docker-local announcement inbox QA fixtures.
-- Run only with: docker exec -i supabase_db_CediWise psql -U postgres -d postgres < this-file
-- This inserts inert campaign/read rows only. It does not invoke a delivery function,
-- push provider, mail provider, update existing rows, or delete existing data.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

DO $guard$
DECLARE
  owner_a uuid;
  owner_b uuid;
BEGIN
  IF current_database() <> 'postgres' THEN
    RAISE EXCEPTION 'Refusing fixture seed: expected the Docker-local Supabase postgres database';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM supabase_migrations.schema_migrations
    WHERE version::text = '99999999999999'
  ) OR NOT EXISTS (
    SELECT 1 FROM supabase_migrations.schema_migrations
    WHERE version::text = '20261029175915'
  ) THEN
    RAISE EXCEPTION 'Refusing fixture seed: local schema marker or audience migration is missing';
  END IF;

  SELECT id INTO owner_a FROM auth.users WHERE email = 'cediwise-dev@example.test';
  SELECT id INTO owner_b FROM auth.users WHERE email = 'reports-admin@example.com';
  IF owner_a IS NULL OR owner_b IS NULL OR owner_a = owner_b THEN
    RAISE EXCEPTION 'Refusing fixture seed: both distinct local QA accounts are required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id IN (owner_a, owner_b)
  ) THEN
    RAISE EXCEPTION 'Refusing fixture seed: audience-isolation owners must not be dashboard admins';
  END IF;
END;
$guard$;

WITH owner AS (
  SELECT id FROM auth.users WHERE email = 'cediwise-dev@example.test'
),
numbered AS (
  SELECT n, md5('cediwise-local-announcement-broadcast-' || n)::uuid AS id
  FROM generate_series(1, 55) AS n
)
INSERT INTO public.announcement_campaigns (
  id, title, body, deep_link, audience_type, status, created_by, sent_at,
  attempted_count, success_count, failure_count, target_user_id, created_at, updated_at
)
SELECT
  numbered.id,
  '[QA Inbox] Update ' || lpad(numbered.n::text, 2, '0'),
  'Local-only announcement pagination fixture ' || lpad(numbered.n::text, 2, '0') || '.',
  '/profile',
  'all',
  CASE
    WHEN numbered.n % 19 = 0 THEN 'unknown'
    WHEN numbered.n % 17 = 0 THEN 'failed'
    WHEN numbered.n % 11 = 0 THEN 'partial'
    ELSE 'sent'
  END,
  owner.id,
  TIMESTAMPTZ '2026-11-26 07:00:00+00' - (numbered.n || ' minutes')::interval,
  2,
  CASE WHEN numbered.n % 11 = 0 OR numbered.n % 17 = 0 OR numbered.n % 19 = 0 THEN 1 ELSE 2 END,
  CASE WHEN numbered.n % 11 = 0 OR numbered.n % 17 = 0 OR numbered.n % 19 = 0 THEN 1 ELSE 0 END,
  NULL,
  TIMESTAMPTZ '2026-11-26 07:00:00+00' - (numbered.n || ' minutes')::interval,
  TIMESTAMPTZ '2026-11-26 07:00:00+00' - (numbered.n || ' minutes')::interval
FROM owner CROSS JOIN numbered
ON CONFLICT (id) DO NOTHING;

WITH owners AS (
  SELECT email, id FROM auth.users
  WHERE email IN ('cediwise-dev@example.test', 'reports-admin@example.com')
),
numbered AS (
  SELECT email, id AS owner_id,
    md5('cediwise-local-announcement-single-' || email)::uuid AS campaign_id
  FROM owners
)
INSERT INTO public.announcement_campaigns (
  id, title, body, deep_link, audience_type, status, created_by, sent_at,
  attempted_count, success_count, failure_count, target_user_id, created_at, updated_at
)
SELECT
  campaign_id,
  '[QA Inbox] Private update for ' || CASE WHEN email = 'cediwise-dev@example.test' THEN 'owner A' ELSE 'owner B' END,
  'Visible only to the addressed local QA account.',
  '/profile',
  'single_user', 'sent',
  (SELECT id FROM auth.users WHERE email = 'cediwise-dev@example.test'),
  TIMESTAMPTZ '2026-11-26 06:00:00+00',
  1, 1, 0,
  owner_id,
  TIMESTAMPTZ '2026-11-26 06:00:00+00',
  TIMESTAMPTZ '2026-11-26 06:00:00+00'
FROM numbered
ON CONFLICT (id) DO NOTHING;

WITH owners AS (
  SELECT email, id FROM auth.users
  WHERE email IN ('cediwise-dev@example.test', 'reports-admin@example.com')
),
campaigns AS (
  SELECT
    md5('cediwise-local-announcement-group-owner-a')::uuid AS id,
    'cediwise-dev@example.test'::text AS eligible_email,
    'reports-admin@example.com'::text AS excluded_email,
    'partial'::text AS campaign_status
  UNION ALL
  SELECT
    md5('cediwise-local-announcement-group-owner-b')::uuid,
    'reports-admin@example.com',
    'cediwise-dev@example.test',
    'sent'
),
inserted_campaigns AS (
  INSERT INTO public.announcement_campaigns (
    id, title, body, deep_link, audience_type, status, created_by, sent_at,
    attempted_count, success_count, failure_count, target_user_id, created_at, updated_at
  )
  SELECT
    campaigns.id,
    '[QA Inbox] Selected group for ' || CASE WHEN campaigns.eligible_email = 'cediwise-dev@example.test' THEN 'owner A' ELSE 'owner B' END,
    'Local-only selected-group audience fixture; no provider delivery was requested.',
    '/profile',
    'selected_group', campaigns.campaign_status,
    (SELECT id FROM auth.users WHERE email = 'cediwise-dev@example.test'),
    TIMESTAMPTZ '2026-11-26 05:00:00+00',
    2, 1, 1, NULL,
    TIMESTAMPTZ '2026-11-26 05:00:00+00',
    TIMESTAMPTZ '2026-11-26 05:00:00+00'
  FROM campaigns
  ON CONFLICT (id) DO NOTHING
  RETURNING id
)
INSERT INTO public.announcement_campaign_recipients (
  campaign_id, user_id, display_label, contact_hint, is_eligible_for_inbox,
  eligible_device_count, excluded_device_count
)
SELECT
  campaigns.id,
  owners.id,
  CASE
    WHEN owners.email = campaigns.eligible_email THEN 'Local QA eligible owner'
    ELSE 'Local QA excluded owner'
  END,
  'local QA account',
  owners.email = campaigns.eligible_email,
  CASE WHEN owners.email = campaigns.eligible_email THEN 1 ELSE 0 END,
  CASE WHEN owners.email = campaigns.eligible_email THEN 0 ELSE 1 END
FROM campaigns
CROSS JOIN owners
ON CONFLICT (campaign_id, user_id) DO NOTHING;

WITH ids AS (
  SELECT id, n AS ordinal
  FROM generate_series(1, 55) AS n
  CROSS JOIN LATERAL (SELECT md5('cediwise-local-announcement-broadcast-' || n)::uuid AS id) fixture
  WHERE n IN (1, 2, 3)
  UNION ALL
  SELECT md5('cediwise-local-announcement-single-' || email)::uuid, 56
  FROM auth.users WHERE email = 'cediwise-dev@example.test'
  UNION ALL
  SELECT md5('cediwise-local-announcement-single-' || email)::uuid, 57
  FROM auth.users WHERE email = 'reports-admin@example.com'
  UNION ALL
  SELECT md5('cediwise-local-announcement-group-owner-a')::uuid, 58
  UNION ALL
  SELECT md5('cediwise-local-announcement-group-owner-b')::uuid, 59
),
readers AS (
  SELECT id AS user_id, 'cediwise-dev@example.test'::text AS email, ordinal
  FROM ids WHERE ordinal IN (1, 2, 56, 58)
  UNION ALL
  SELECT id AS user_id, 'reports-admin@example.com'::text AS email, ordinal
  FROM ids WHERE ordinal IN (3, 57, 59)
)
INSERT INTO public.user_announcement_reads (user_id, campaign_id, read_at)
SELECT auth_user.id, readers.user_id,
  TIMESTAMPTZ '2026-11-26 07:00:00+00' - (readers.ordinal || ' minutes')::interval
FROM readers
JOIN auth.users auth_user ON auth_user.email = readers.email
ON CONFLICT (user_id, campaign_id) DO NOTHING;

DO $verify$
DECLARE
  fixture_campaigns integer;
  fixture_recipients integer;
  fixture_reads integer;
BEGIN
  SELECT count(*) INTO fixture_campaigns
  FROM public.announcement_campaigns
  WHERE id::text IN (
    SELECT md5('cediwise-local-announcement-broadcast-' || n)::uuid::text
    FROM generate_series(1, 55) AS n
    UNION ALL
    SELECT md5('cediwise-local-announcement-single-' || email)::uuid::text
    FROM auth.users WHERE email IN ('cediwise-dev@example.test', 'reports-admin@example.com')
    UNION ALL
    SELECT md5('cediwise-local-announcement-group-owner-a')::uuid::text
    UNION ALL
    SELECT md5('cediwise-local-announcement-group-owner-b')::uuid::text
  );

  SELECT count(*) INTO fixture_recipients
  FROM public.announcement_campaign_recipients
  WHERE campaign_id IN (
    md5('cediwise-local-announcement-group-owner-a')::uuid,
    md5('cediwise-local-announcement-group-owner-b')::uuid
  );

  WITH expected_reads(email, campaign_id) AS (
    VALUES
      ('cediwise-dev@example.test', md5('cediwise-local-announcement-broadcast-1')::uuid),
      ('cediwise-dev@example.test', md5('cediwise-local-announcement-broadcast-2')::uuid),
      ('reports-admin@example.com', md5('cediwise-local-announcement-broadcast-3')::uuid),
      ('cediwise-dev@example.test', md5('cediwise-local-announcement-single-cediwise-dev@example.test')::uuid),
      ('reports-admin@example.com', md5('cediwise-local-announcement-single-reports-admin@example.com')::uuid),
      ('cediwise-dev@example.test', md5('cediwise-local-announcement-group-owner-a')::uuid),
      ('reports-admin@example.com', md5('cediwise-local-announcement-group-owner-b')::uuid)
  )
  SELECT count(*) INTO fixture_reads
  FROM expected_reads expected
  JOIN auth.users owner ON owner.email = expected.email
  JOIN public.user_announcement_reads reads
    ON reads.user_id = owner.id AND reads.campaign_id = expected.campaign_id;

  IF fixture_campaigns <> 59 OR fixture_recipients <> 4 OR fixture_reads <> 7 THEN
    RAISE EXCEPTION 'Fixture verification failed: campaigns %, recipients %, read states %',
      fixture_campaigns, fixture_recipients, fixture_reads;
  END IF;
END;
$verify$;

COMMIT;
