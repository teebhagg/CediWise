ALTER TABLE public.tax_config
  ADD COLUMN IF NOT EXISTS source_evidence jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.tax_config
  DROP CONSTRAINT IF EXISTS tax_config_source_evidence_array_check;
ALTER TABLE public.tax_config
  ADD CONSTRAINT tax_config_source_evidence_array_check
  CHECK (jsonb_typeof(source_evidence) = 'array');

COMMENT ON COLUMN public.tax_config.source_evidence IS
  'Official source URLs, retrieval timestamps, SHA-256 content hashes, effective dates, and extracted fields used to prepare a reviewed tax-rule draft.';

-- Public calculator clients receive only the columns explicitly granted by
-- the tax-config publication migration. Source evidence remains admin-only.
REVOKE SELECT (source_evidence) ON TABLE public.tax_config FROM PUBLIC, anon, authenticated;
