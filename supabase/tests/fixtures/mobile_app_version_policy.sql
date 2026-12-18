-- Additive, idempotent app-version policy fixtures for CediWise mobile QA.
-- Run only with: docker exec -i supabase_db_CediWise psql -U postgres -d postgres -v ON_ERROR_STOP=1 < this-file
-- Every fixture remains inactive. The existing active policy is not changed.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $guard$
BEGIN
  IF current_database() <> 'postgres' THEN
    RAISE EXCEPTION 'Refusing fixture seed: expected the Docker-local Supabase postgres database';
  END IF;

  IF inet_server_addr() IS NOT NULL THEN
    RAISE EXCEPTION 'Refusing fixture seed: connect through the verified local Docker database socket';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM supabase_migrations.schema_migrations
    WHERE version::text = '99999999999999'
  ) THEN
    RAISE EXCEPTION 'Refusing fixture seed: Docker-local schema marker is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'app_versions'
      AND column_name = 'requires_update'
  ) THEN
    RAISE EXCEPTION 'Refusing fixture seed: expected update-policy schema is missing';
  END IF;
END;
$guard$;

WITH cases(platform, case_key, minimum_version, requires_update, notes) AS (
  VALUES
    ('ios', 'installed-below-minimum', '0.3.3', true,
      '[QA fixture] Simulated installed 0.3.2 is below required 0.3.3.'),
    ('ios', 'installed-equals-minimum', '0.3.2', true,
      '[QA fixture] Simulated installed 0.3.2 equals required 0.3.2.'),
    ('ios', 'installed-above-minimum', '0.3.1', true,
      '[QA fixture] Simulated installed 0.3.2 is above required 0.3.1.'),
    ('ios', 'optional-update', '0.3.3', false,
      '[QA fixture] Optional update remains dismissible.'),
    ('ios', 'malformed-version', 'qa-invalid-version', true,
      '[QA fixture] Malformed version must fail closed without activating a gate.'),
    ('android', 'installed-below-minimum', '0.3.3', true,
      '[QA fixture] Simulated installed 0.3.2 is below required 0.3.3.'),
    ('android', 'installed-equals-minimum', '0.3.2', true,
      '[QA fixture] Simulated installed 0.3.2 equals required 0.3.2.'),
    ('android', 'installed-above-minimum', '0.3.1', true,
      '[QA fixture] Simulated installed 0.3.2 is above required 0.3.1.'),
    ('android', 'optional-update', '0.3.3', false,
      '[QA fixture] Optional update remains dismissible.'),
    ('android', 'malformed-version', 'qa-invalid-version', true,
      '[QA fixture] Malformed version must fail closed without activating a gate.')
), fixture_rows AS (
  SELECT
    md5('cediwise-mobile-app-version-' || platform || '-' || case_key)::uuid AS id,
    platform,
    minimum_version AS version,
    false AS is_active,
    requires_update,
    notes AS release_notes
  FROM cases
)
INSERT INTO public.app_versions (
  id, platform, version, is_active, requires_update, release_notes
)
SELECT id, platform, version, is_active, requires_update, release_notes
FROM fixture_rows
ON CONFLICT (id) DO UPDATE SET
  platform = EXCLUDED.platform,
  version = EXCLUDED.version,
  is_active = false,
  requires_update = EXCLUDED.requires_update,
  release_notes = EXCLUDED.release_notes;

DO $verify$
DECLARE
  fixture_count integer;
  active_count integer;
BEGIN
  SELECT count(*) INTO fixture_count
  FROM public.app_versions
  WHERE id IN (
    SELECT md5('cediwise-mobile-app-version-' || platform || '-' || case_key)::uuid
    FROM (VALUES
      ('ios', 'installed-below-minimum'),
      ('ios', 'installed-equals-minimum'),
      ('ios', 'installed-above-minimum'),
      ('ios', 'optional-update'),
      ('ios', 'malformed-version'),
      ('android', 'installed-below-minimum'),
      ('android', 'installed-equals-minimum'),
      ('android', 'installed-above-minimum'),
      ('android', 'optional-update'),
      ('android', 'malformed-version')
    ) AS keys(platform, case_key)
  );

  SELECT count(*) INTO active_count
  FROM public.app_versions
  WHERE id IN (
    SELECT md5('cediwise-mobile-app-version-' || platform || '-' || case_key)::uuid
    FROM (VALUES
      ('ios', 'installed-below-minimum'),
      ('ios', 'installed-equals-minimum'),
      ('ios', 'installed-above-minimum'),
      ('ios', 'optional-update'),
      ('ios', 'malformed-version'),
      ('android', 'installed-below-minimum'),
      ('android', 'installed-equals-minimum'),
      ('android', 'installed-above-minimum'),
      ('android', 'optional-update'),
      ('android', 'malformed-version')
    ) AS keys(platform, case_key)
  ) AND is_active;

  IF fixture_count <> 10 OR active_count <> 0 THEN
    RAISE EXCEPTION 'Update fixture verification failed: rows %, active rows %', fixture_count, active_count;
  END IF;
END;
$verify$;

COMMIT;
