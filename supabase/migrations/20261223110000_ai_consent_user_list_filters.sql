-- Let scheduled jobs skip users they would discard anyway: reminders switched
-- off, or no active push device. Both filters default off.
SET lock_timeout = '3s';

DROP FUNCTION IF EXISTS public.list_ai_consent_user_ids(text, uuid, integer);

CREATE OR REPLACE FUNCTION public.list_ai_consent_user_ids(
  p_policy_version text,
  p_after_user_id uuid,
  p_limit integer,
  p_require_reminders boolean DEFAULT false,
  p_require_active_device boolean DEFAULT false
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
      AND (NOT coalesce(p_require_reminders, false) OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = u.id AND p.notification_preferences->>'N-REMINDER' = 'true'))
      AND (NOT coalesce(p_require_active_device, false) OR EXISTS (
        SELECT 1 FROM public.push_devices d
        WHERE d.user_id = u.id AND d.is_active))
    ORDER BY u.id
    LIMIT least(greatest(coalesce(p_limit, 500), 1), 500);
END;
$$;

REVOKE ALL ON FUNCTION public.list_ai_consent_user_ids(text, uuid, integer, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_ai_consent_user_ids(text, uuid, integer, boolean, boolean) TO service_role;

RESET lock_timeout;
