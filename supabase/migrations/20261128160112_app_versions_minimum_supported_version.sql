-- Keep the newest published release separate from the oldest version allowed
-- to continue. NULL preserves the existing requires_update/version behavior
-- until a compatible client explicitly reads this field.
ALTER TABLE public.app_versions
  ADD COLUMN IF NOT EXISTS minimum_supported_version text;

ALTER TABLE public.app_versions
  DROP CONSTRAINT IF EXISTS app_versions_minimum_supported_version_format_check;

ALTER TABLE public.app_versions
  ADD CONSTRAINT app_versions_minimum_supported_version_format_check
  CHECK (
    minimum_supported_version IS NULL
    OR minimum_supported_version ~ '^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){0,2}$'
  );

COMMENT ON COLUMN public.app_versions.minimum_supported_version IS
  'Oldest installed mobile version allowed to continue. NULL leaves the current client policy unchanged.';
