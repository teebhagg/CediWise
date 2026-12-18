-- Repeatable onboarding and feature-guide personas for local mobile QA.
-- Run only against Docker-local Supabase; this creates isolated example.test users.
-- It does not modify cediwise-dev@example.test or reports-admin@example.com.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $guard$
DECLARE
  identity_collision boolean;
BEGIN
  IF current_database() <> 'postgres' OR inet_server_addr() IS NOT NULL THEN
    RAISE EXCEPTION 'Refusing onboarding fixtures outside the verified local Docker database socket';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM supabase_migrations.schema_migrations
    WHERE version::text = '99999999999999'
  ) THEN
    RAISE EXCEPTION 'Refusing onboarding fixtures: local schema sentinel is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'user_feature_guide_state'
  ) THEN
    RAISE EXCEPTION 'Apply the feature-guide migration locally before seeding personas';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM (VALUES
      ('cediwise-qa-fresh@example.test', md5('cediwise-qa-onboarding-fresh')::uuid),
      ('cediwise-qa-partial@example.test', md5('cediwise-qa-onboarding-partial')::uuid),
      ('cediwise-qa-returning@example.test', md5('cediwise-qa-onboarding-returning')::uuid),
      ('cediwise-qa-guide-completed@example.test', md5('cediwise-qa-onboarding-guide-completed')::uuid),
      ('cediwise-qa-new-feature@example.test', md5('cediwise-qa-onboarding-new-feature')::uuid)
    ) AS fixture(email, expected_id)
    JOIN auth.users existing ON existing.email = fixture.email
    WHERE existing.id <> fixture.expected_id
  ) INTO identity_collision;

  IF identity_collision THEN
    RAISE EXCEPTION 'Refusing onboarding fixtures: a QA alias is already owned by a different local auth user';
  END IF;
END;
$guard$;

WITH personas(email, fixture_key, display_name, setup_completed, created_at) AS (
  VALUES
    ('cediwise-qa-fresh@example.test', 'fresh', 'QA Fresh Signup', false, now()),
    ('cediwise-qa-partial@example.test', 'partial', 'QA Partial Setup', false, now()),
    ('cediwise-qa-returning@example.test', 'returning', 'QA Returning User', true, TIMESTAMPTZ '2025-08-01 12:00:00+00'),
    ('cediwise-qa-guide-completed@example.test', 'guide-completed', 'QA Completed Guide', true, TIMESTAMPTZ '2025-08-01 12:00:00+00'),
    ('cediwise-qa-new-feature@example.test', 'new-feature', 'QA New Feature Guide', true, TIMESTAMPTZ '2025-08-01 12:00:00+00')
), ids AS (
  SELECT
    email,
    fixture_key,
    display_name,
    setup_completed,
    created_at,
    md5('cediwise-qa-onboarding-' || fixture_key)::uuid AS id
  FROM personas
)
INSERT INTO auth.users (
  instance_id, id, aud, role, email, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  is_sso_user, is_anonymous
)
SELECT
  '00000000-0000-0000-0000-000000000000'::uuid,
  id,
  'authenticated',
  'authenticated',
  email,
  now(),
  jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
  jsonb_build_object('full_name', display_name, 'qa_fixture', true),
  created_at,
  now(),
  false,
  false
FROM ids
ON CONFLICT (id) DO UPDATE SET
  email = EXCLUDED.email,
  aud = EXCLUDED.aud,
  role = EXCLUDED.role,
  email_confirmed_at = EXCLUDED.email_confirmed_at,
  raw_app_meta_data = EXCLUDED.raw_app_meta_data,
  raw_user_meta_data = EXCLUDED.raw_user_meta_data,
  updated_at = EXCLUDED.updated_at;

WITH personas(email, fixture_key, display_name, setup_completed, created_at) AS (
  VALUES
    ('cediwise-qa-fresh@example.test', 'fresh', 'QA Fresh Signup', false, now()),
    ('cediwise-qa-partial@example.test', 'partial', 'QA Partial Setup', false, now()),
    ('cediwise-qa-returning@example.test', 'returning', 'QA Returning User', true, TIMESTAMPTZ '2025-08-01 12:00:00+00'),
    ('cediwise-qa-guide-completed@example.test', 'guide-completed', 'QA Completed Guide', true, TIMESTAMPTZ '2025-08-01 12:00:00+00'),
    ('cediwise-qa-new-feature@example.test', 'new-feature', 'QA New Feature Guide', true, TIMESTAMPTZ '2025-08-01 12:00:00+00')
), ids AS (
  SELECT
    email,
    fixture_key,
    display_name,
    setup_completed,
    created_at,
    md5('cediwise-qa-onboarding-' || fixture_key)::uuid AS id
  FROM personas
)
INSERT INTO auth.identities (
  id, provider_id, user_id, identity_data, provider, created_at, updated_at
)
SELECT
  md5('cediwise-qa-onboarding-identity-' || fixture_key)::uuid,
  id::text,
  id,
  jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
  'email',
  now(),
  now()
FROM ids
ON CONFLICT (provider_id, provider) DO NOTHING;

WITH personas(email, fixture_key, setup_completed, created_at) AS (
  VALUES
    ('cediwise-qa-fresh@example.test', 'fresh', false, now()),
    ('cediwise-qa-partial@example.test', 'partial', false, now()),
    ('cediwise-qa-returning@example.test', 'returning', true, TIMESTAMPTZ '2025-08-01 12:00:00+00'),
    ('cediwise-qa-guide-completed@example.test', 'guide-completed', true, TIMESTAMPTZ '2025-08-01 12:00:00+00'),
    ('cediwise-qa-new-feature@example.test', 'new-feature', true, TIMESTAMPTZ '2025-08-01 12:00:00+00')
), ids AS (
  SELECT email, setup_completed, created_at,
    md5('cediwise-qa-onboarding-' || fixture_key)::uuid AS id
  FROM personas
)
INSERT INTO public.profiles (id, created_at, updated_at, setup_completed)
SELECT id, created_at, now(), setup_completed FROM ids
ON CONFLICT (id) DO UPDATE SET
  created_at = EXCLUDED.created_at,
  updated_at = EXCLUDED.updated_at,
  setup_completed = EXCLUDED.setup_completed;

WITH personas(email, fixture_key, state_1_status, state_2_status, state_at) AS (
  VALUES
    ('cediwise-qa-partial@example.test', 'partial', 'in_progress', 'never_seen', now()),
    ('cediwise-qa-returning@example.test', 'returning', 'invalidated', 'completed', TIMESTAMPTZ '2025-08-02 12:00:00+00'),
    ('cediwise-qa-guide-completed@example.test', 'guide-completed', 'invalidated', 'completed', TIMESTAMPTZ '2025-08-02 12:00:00+00'),
    ('cediwise-qa-new-feature@example.test', 'new-feature', 'invalidated', 'completed', TIMESTAMPTZ '2025-08-02 12:00:00+00')
), ids AS (
  SELECT md5('cediwise-qa-onboarding-' || fixture_key)::uuid AS user_id,
    state_1_status, state_2_status, state_at
  FROM personas
)
INSERT INTO public.user_onboarding_state (
  user_id, onboarding_version, state_1_status, state_1_seen_at,
  state_1_invalidated_at, state_2_status, state_2_seen_at,
  state_2_completed_at, created_at, updated_at
)
SELECT
  user_id, 1, state_1_status, state_at,
  CASE WHEN state_1_status = 'invalidated' THEN state_at END,
  state_2_status,
  CASE WHEN state_2_status = 'completed' THEN state_at END,
  CASE WHEN state_2_status = 'completed' THEN state_at END,
  state_at, now()
FROM ids
ON CONFLICT (user_id) DO UPDATE SET
  onboarding_version = EXCLUDED.onboarding_version,
  state_1_status = EXCLUDED.state_1_status,
  state_1_seen_at = EXCLUDED.state_1_seen_at,
  state_1_invalidated_at = EXCLUDED.state_1_invalidated_at,
  state_2_status = EXCLUDED.state_2_status,
  state_2_seen_at = EXCLUDED.state_2_seen_at,
  state_2_completed_at = EXCLUDED.state_2_completed_at,
  updated_at = EXCLUDED.updated_at;

-- Reset only this fixture-owned alias so the new guide remains eligible after reseeding.
DELETE FROM public.user_feature_guide_state
WHERE user_id = md5('cediwise-qa-onboarding-new-feature')::uuid
  AND guide_key = 'batch-expense-entry';

INSERT INTO public.user_feature_guide_state (
  user_id, guide_key, revision, status, started_at, completed_at, created_at, updated_at
)
VALUES (
  md5('cediwise-qa-onboarding-guide-completed')::uuid,
  'batch-expense-entry', 1, 'completed',
  TIMESTAMPTZ '2025-08-02 12:00:00+00',
  TIMESTAMPTZ '2025-08-02 12:05:00+00',
  TIMESTAMPTZ '2025-08-02 12:00:00+00',
  now()
)
ON CONFLICT (user_id, guide_key) DO UPDATE SET
  revision = EXCLUDED.revision,
  status = EXCLUDED.status,
  started_at = EXCLUDED.started_at,
  dismissed_at = NULL,
  completed_at = EXCLUDED.completed_at,
  updated_at = EXCLUDED.updated_at;

DO $verify$
DECLARE
  account_count integer;
  onboarding_count integer;
  guide_count integer;
  fresh_has_state boolean;
  eligible_guide_has_state boolean;
BEGIN
  SELECT count(*) INTO account_count
  FROM auth.users
  WHERE email IN (
    'cediwise-qa-fresh@example.test',
    'cediwise-qa-partial@example.test',
    'cediwise-qa-returning@example.test',
    'cediwise-qa-guide-completed@example.test',
    'cediwise-qa-new-feature@example.test'
  );

  SELECT count(*) INTO onboarding_count
  FROM public.user_onboarding_state
  WHERE user_id IN (
    md5('cediwise-qa-onboarding-partial')::uuid,
    md5('cediwise-qa-onboarding-returning')::uuid,
    md5('cediwise-qa-onboarding-guide-completed')::uuid,
    md5('cediwise-qa-onboarding-new-feature')::uuid
  );

  SELECT count(*) INTO guide_count
  FROM public.user_feature_guide_state
  WHERE user_id = md5('cediwise-qa-onboarding-guide-completed')::uuid
    AND guide_key = 'batch-expense-entry'
    AND revision = 1
    AND status = 'completed';

  SELECT EXISTS (
    SELECT 1 FROM public.user_onboarding_state
    WHERE user_id = md5('cediwise-qa-onboarding-fresh')::uuid
  ) INTO fresh_has_state;

  SELECT EXISTS (
    SELECT 1 FROM public.user_feature_guide_state
    WHERE user_id = md5('cediwise-qa-onboarding-new-feature')::uuid
      AND guide_key = 'batch-expense-entry'
  ) INTO eligible_guide_has_state;

  IF account_count <> 5 OR onboarding_count <> 4 OR guide_count <> 1
    OR fresh_has_state OR eligible_guide_has_state THEN
    RAISE EXCEPTION 'Onboarding fixture verification failed: accounts %, onboarding %, completed guides %, fresh-state %, eligible-guide-state %',
      account_count, onboarding_count, guide_count, fresh_has_state, eligible_guide_has_state;
  END IF;
END;
$verify$;

COMMIT;
