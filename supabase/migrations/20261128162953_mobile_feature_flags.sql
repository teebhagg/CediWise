CREATE TABLE IF NOT EXISTS public.mobile_feature_flags (
  flag_key text PRIMARY KEY CHECK (flag_key ~ '^[a-z][a-z0-9_]{1,63}$'),
  enabled boolean NOT NULL DEFAULT false,
  rollout_percentage smallint NOT NULL DEFAULT 0 CHECK (rollout_percentage BETWEEN 0 AND 100),
  platform text NOT NULL DEFAULT 'all' CHECK (platform IN ('all', 'ios', 'android')),
  minimum_app_version text CHECK (
    minimum_app_version IS NULL
    OR minimum_app_version ~ '^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){0,2}$'
  ),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

ALTER TABLE public.mobile_feature_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mobile_feature_flags FROM public, anon, authenticated;
GRANT SELECT ON TABLE public.mobile_feature_flags TO anon, authenticated;
GRANT ALL ON TABLE public.mobile_feature_flags TO service_role;
DROP POLICY IF EXISTS mobile_feature_flags_public_read ON public.mobile_feature_flags;
CREATE POLICY mobile_feature_flags_public_read
  ON public.mobile_feature_flags FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.mobile_feature_flag_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flag_key text NOT NULL,
  enabled boolean NOT NULL,
  rollout_percentage smallint NOT NULL CHECK (rollout_percentage BETWEEN 0 AND 100),
  platform text NOT NULL CHECK (platform IN ('all', 'ios', 'android')),
  minimum_app_version text,
  actor_user_id uuid,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mobile_feature_flag_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mobile_feature_flag_history FROM public, anon, authenticated;
GRANT ALL ON TABLE public.mobile_feature_flag_history TO service_role;

INSERT INTO public.mobile_feature_flags (flag_key, enabled, rollout_percentage, platform)
VALUES ('value_first_onboarding_v1', false, 0, 'all')
ON CONFLICT (flag_key) DO NOTHING;

COMMENT ON TABLE public.mobile_feature_flags IS
  'Public read-only rollout controls for already-shipped mobile code paths. Not an entitlement boundary.';
