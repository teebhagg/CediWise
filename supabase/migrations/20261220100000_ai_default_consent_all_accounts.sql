-- Installed apps read ai_privacy_consents directly, so AI shows as on only when a row exists.
-- Give every existing and new account the default row. An explicit withdrawal is left as it is.
-- The version must match AI_CONSENT_POLICY_VERSION; a policy change needs a new migration.

DO $backfill$
BEGIN
  -- Holds back consent changes until the backfill commits, so a withdrawal made meanwhile
  -- is applied after it rather than overwritten.
  LOCK TABLE public.ai_privacy_consents IN SHARE ROW EXCLUSIVE MODE;

  WITH targets AS (
    SELECT u.id FROM auth.users u
    LEFT JOIN public.ai_privacy_consents c ON c.user_id = u.id
    WHERE c.user_id IS NULL OR (c.consented AND c.policy_version <> '2026-12-17-v1')
  ), events AS (
    INSERT INTO public.ai_privacy_consent_events(user_id, policy_version, event_type)
    SELECT id, '2026-12-17-v1', 'default' FROM targets
    RETURNING id, user_id
  )
  INSERT INTO public.ai_privacy_consents(user_id, policy_version, consented, event_id)
  SELECT user_id, '2026-12-17-v1', true, id FROM events
  ON CONFLICT (user_id) DO UPDATE SET
    policy_version = excluded.policy_version,
    consented = excluded.consented,
    event_id = excluded.event_id,
    updated_at = now();
END;
$backfill$;

CREATE OR REPLACE FUNCTION public.add_default_ai_consent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event_id uuid;
BEGIN
  INSERT INTO public.ai_privacy_consent_events(user_id, policy_version, event_type)
  VALUES (NEW.id, '2026-12-17-v1', 'default')
  RETURNING id INTO v_event_id;

  INSERT INTO public.ai_privacy_consents(user_id, policy_version, consented, event_id)
  VALUES (NEW.id, '2026-12-17-v1', true, v_event_id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Sign-up must not fail over this; the Edge Functions write the default on first use.
  RAISE WARNING 'default AI consent not written for new user: %', SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.add_default_ai_consent() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS add_default_ai_consent ON auth.users;
CREATE TRIGGER add_default_ai_consent
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.add_default_ai_consent();
