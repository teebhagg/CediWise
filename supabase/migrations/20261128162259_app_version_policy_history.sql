CREATE TABLE IF NOT EXISTS public.app_version_policy_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  version text NOT NULL CHECK (version ~ '^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){0,2}$'),
  minimum_supported_version text CHECK (
    minimum_supported_version IS NULL
    OR minimum_supported_version ~ '^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){0,2}$'
  ),
  requires_update boolean NOT NULL,
  release_notes text,
  actor_user_id uuid,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_version_policy_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_version_policy_history FROM public, anon, authenticated;
GRANT ALL ON TABLE public.app_version_policy_history TO service_role;

CREATE INDEX IF NOT EXISTS app_version_policy_history_platform_recorded_idx
  ON public.app_version_policy_history (platform, recorded_at DESC);

COMMENT ON TABLE public.app_version_policy_history IS
  'Service-role-only audit log of administrator-published mobile update policies.';
