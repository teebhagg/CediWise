BEGIN;
SELECT plan(3);

SELECT has_column('public', 'tax_config', 'source_evidence', 'tax rules preserve source evidence');
SELECT ok(
  NOT has_column_privilege('anon', 'public.tax_config', 'source_evidence', 'SELECT')
  AND NOT has_column_privilege('authenticated', 'public.tax_config', 'source_evidence', 'SELECT'),
  'source evidence is not exposed to calculator clients'
);
SELECT ok(
  EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tax_config'::regclass
      AND conname = 'tax_config_source_evidence_array_check'
  ),
  'source evidence must be a JSON array'
);

SELECT * FROM finish();
ROLLBACK;
