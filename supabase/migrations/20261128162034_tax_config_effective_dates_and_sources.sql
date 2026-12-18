-- Add provenance without changing tax calculations or replacing any rules.
ALTER TABLE public.tax_config
  ADD COLUMN IF NOT EXISTS effective_from date,
  ADD COLUMN IF NOT EXISTS rule_version text,
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS validated_at timestamptz;

ALTER TABLE public.tax_config
  DROP CONSTRAINT IF EXISTS tax_config_rule_version_nonempty_check;

ALTER TABLE public.tax_config
  ADD CONSTRAINT tax_config_rule_version_nonempty_check
  CHECK (rule_version IS NULL OR length(btrim(rule_version)) > 0);

COMMENT ON COLUMN public.tax_config.effective_from IS
  'Date from which this reviewed tax configuration applies.';
COMMENT ON COLUMN public.tax_config.rule_version IS
  'Human-readable source/version identifier for this reviewed tax configuration.';
COMMENT ON COLUMN public.tax_config.source_url IS
  'Official source URL used to verify this tax configuration.';
COMMENT ON COLUMN public.tax_config.validated_at IS
  'Timestamp when an authorized editor last verified this configuration against its source.';

-- The existing local monthly 2026 PAYE row was checked against the GRA page
-- effective 2026-09-01. Record provenance only; preserve every tax value.
UPDATE public.tax_config
SET effective_from = DATE '2026-09-01',
    rule_version = 'GRA Income Tax (Amendment) Act, 2026 (Act 1178)',
    source_url = 'https://gra.gov.gh/domestic-tax/tax-types/paye/',
    validated_at = now()
WHERE country = 'ghana'
  AND year = 2026
  AND bracket_period = 'monthly'
  AND status::text = 'active';
