-- Taking a case checks for an existing owner while holding the row lock, so two
-- administrators who take the same case together cannot both succeed.
CREATE FUNCTION private.admin_take_support_case(
  p_case_id uuid,
  p_request_key uuid,
  p_actor_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_case public.support_cases%ROWTYPE;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;
  IF p_actor_user_id IS NULL OR p_request_key IS NULL THEN
    RAISE EXCEPTION 'Actor and request key are required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_case FROM public.support_cases WHERE id = p_case_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Support case not found' USING ERRCODE = 'P0002'; END IF;
  -- A retry after a lost response.
  IF v_case.assignee_user_id = p_actor_user_id THEN RETURN; END IF;
  IF v_case.assignee_user_id IS NOT NULL THEN
    RAISE EXCEPTION 'Someone else has already taken this case. Refresh to see who.' USING ERRCODE = 'P0001';
  END IF;

  PERFORM private.admin_update_support_case(
    p_case_id,
    jsonb_build_object('assigneeUserId', p_actor_user_id, 'requestKey', p_request_key)
      || CASE WHEN v_case.status = 'open' THEN '{"status":"in_progress"}'::jsonb ELSE '{}'::jsonb END,
    v_case.reason_code,
    p_actor_user_id
  );
END;
$$;

CREATE FUNCTION public.admin_take_support_case(
  p_case_id uuid,
  p_request_key uuid,
  p_actor_user_id uuid
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.admin_take_support_case(p_case_id, p_request_key, p_actor_user_id);
$$;

REVOKE ALL ON FUNCTION private.admin_take_support_case(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_take_support_case(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.admin_take_support_case(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_take_support_case(uuid, uuid, uuid) TO service_role;

-- Priority is stored as text. The API can sort by this function as if it were a column,
-- so the most urgent cases come from one read, before any limit.
CREATE FUNCTION public.priority_rank(public.support_cases)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT array_position(ARRAY['low', 'normal', 'high', 'urgent'], $1.priority);
$$;
REVOKE ALL ON FUNCTION public.priority_rank(public.support_cases) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.priority_rank(public.support_cases) TO service_role;
