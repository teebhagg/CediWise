-- Account-scoped completion state for dismissible, revisioned in-app feature guides.
-- Existing first-run onboarding rows and status semantics are unchanged.

BEGIN;

CREATE TABLE IF NOT EXISTS public.user_feature_guide_state (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  guide_key text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  status text NOT NULL CHECK (status IN ('in_progress', 'dismissed', 'completed')),
  started_at timestamptz,
  dismissed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY (user_id, guide_key),
  CONSTRAINT user_feature_guide_state_key_check
    CHECK (guide_key ~ '^[a-z0-9][a-z0-9._-]{0,79}$')
);

ALTER TABLE public.user_feature_guide_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own feature guide state"
  ON public.user_feature_guide_state;
CREATE POLICY "Users can read own feature guide state"
  ON public.user_feature_guide_state
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own feature guide state"
  ON public.user_feature_guide_state;
CREATE POLICY "Users can insert own feature guide state"
  ON public.user_feature_guide_state
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own feature guide state"
  ON public.user_feature_guide_state;
CREATE POLICY "Users can update own feature guide state"
  ON public.user_feature_guide_state
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users cannot delete feature guide state"
  ON public.user_feature_guide_state;
CREATE POLICY "Users cannot delete feature guide state"
  ON public.user_feature_guide_state
  FOR DELETE TO authenticated
  USING (false);

GRANT SELECT, INSERT, UPDATE ON public.user_feature_guide_state TO authenticated;
GRANT ALL ON public.user_feature_guide_state TO service_role;

DROP TRIGGER IF EXISTS set_updated_at ON public.user_feature_guide_state;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.user_feature_guide_state
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

COMMIT;
