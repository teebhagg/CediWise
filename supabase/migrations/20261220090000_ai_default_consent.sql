-- AI assistance is on by default. The persistence, cost and push safeguards all require a stored
-- consent row, so the default is written as one, marked 'default' to keep it apart from a real grant.

ALTER TABLE public.ai_privacy_consent_events
  DROP CONSTRAINT ai_privacy_consent_events_event_type_check,
  ADD CONSTRAINT ai_privacy_consent_events_event_type_check
    CHECK (event_type IN ('granted', 'withdrawn', 'default'));

-- Writes the default only when the user has made no choice; returns whatever row is then current.
CREATE OR REPLACE FUNCTION public.ensure_default_ai_consent(p_user_id uuid, p_policy_version text)
RETURNS TABLE (policy_version text, consented boolean, event_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event_id uuid;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'service_role_required';
  END IF;
  IF p_user_id IS NULL OR p_policy_version IS NULL OR length(trim(p_policy_version)) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'invalid_ai_consent';
  END IF;

  -- Same lock as set_ai_privacy_consent, so a concurrent withdrawal cannot be overwritten.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ai-consent:' || p_user_id::text, 0)
  );

  IF NOT EXISTS (
    SELECT 1 FROM public.ai_privacy_consents c
    JOIN public.ai_privacy_consent_events e ON e.id = c.event_id
    WHERE c.user_id = p_user_id AND (e.event_type <> 'default' OR c.policy_version = p_policy_version)
  ) THEN
    INSERT INTO public.ai_privacy_consent_events(user_id, policy_version, event_type)
    VALUES (p_user_id, p_policy_version, 'default')
    RETURNING id INTO v_event_id;

    INSERT INTO public.ai_privacy_consents AS c (user_id, policy_version, consented, event_id, updated_at)
    VALUES (p_user_id, p_policy_version, true, v_event_id, now())
    ON CONFLICT (user_id) DO UPDATE SET
      policy_version = excluded.policy_version,
      consented = excluded.consented,
      event_id = excluded.event_id,
      updated_at = excluded.updated_at;
  END IF;

  RETURN QUERY SELECT c.policy_version, c.consented, c.event_id
    FROM public.ai_privacy_consents c WHERE c.user_id = p_user_id;
END;
$$;

-- Users scheduled AI work may consider: no choice yet, default-on, or a current grant.
CREATE OR REPLACE FUNCTION public.list_ai_consent_user_ids(
  p_policy_version text,
  p_after_user_id uuid,
  p_limit integer
)
RETURNS TABLE (user_id uuid)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'service_role_required';
  END IF;

  RETURN QUERY
    SELECT u.id FROM auth.users u
    LEFT JOIN public.ai_privacy_consents c ON c.user_id = u.id
    LEFT JOIN public.ai_privacy_consent_events e ON e.id = c.event_id
    WHERE (p_after_user_id IS NULL OR u.id > p_after_user_id)
      AND (c.user_id IS NULL
        OR e.event_type = 'default'
        OR (c.consented AND c.policy_version = p_policy_version))
    ORDER BY u.id
    LIMIT least(greatest(coalesce(p_limit, 500), 1), 500);
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_default_ai_consent(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_ai_consent_user_ids(text, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_default_ai_consent(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_ai_consent_user_ids(text, uuid, integer) TO service_role;
