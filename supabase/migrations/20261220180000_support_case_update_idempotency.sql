-- The new table's foreign keys briefly lock auth.users and support_cases.
SET lock_timeout = '3s';

CREATE TABLE private.support_case_update_requests (
  request_key uuid PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES public.support_cases(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  request_fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
ALTER TABLE private.support_case_update_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.support_case_update_requests FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX support_case_update_requests_case_idx
  ON private.support_case_update_requests(case_id);

CREATE OR REPLACE FUNCTION private.admin_update_support_case(
  p_case_id uuid,
  p_changes jsonb,
  p_reason_code text,
  p_actor_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_case public.support_cases%ROWTYPE;
  v_new_status text;
  v_new_priority text;
  v_new_assignee uuid;
  v_old_values jsonb;
  v_new_values jsonb;
  v_request_key uuid;
  v_request_fingerprint text;
  v_inserted_request_key uuid;
  v_existing_request private.support_case_update_requests%ROWTYPE;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;
  IF p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Actor is required' USING ERRCODE = '22023';
  END IF;
  IF p_changes IS NULL OR jsonb_typeof(p_changes) <> 'object' OR
     p_changes - 'requestKey' = '{}'::jsonb OR
     EXISTS (SELECT 1 FROM jsonb_object_keys(p_changes) AS k(key)
       WHERE key NOT IN ('status', 'priority', 'assigneeUserId', 'requestKey')) THEN
    RAISE EXCEPTION 'Invalid case changes' USING ERRCODE = '22023';
  END IF;
  IF p_reason_code NOT IN ('support_request', 'billing_question', 'account_access', 'technical_issue', 'feature_question', 'data_request', 'other') THEN
    RAISE EXCEPTION 'Invalid reason code' USING ERRCODE = '22023';
  END IF;
  IF p_changes ? 'requestKey' THEN
    IF p_changes->>'requestKey' IS NULL OR p_changes->>'requestKey' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Invalid update request key' USING ERRCODE = '22023';
    END IF;
    v_request_key := (p_changes->>'requestKey')::uuid;
  ELSE
    -- Older dashboard instances omit retry keys during a migration-first rollout.
    v_request_key := pg_catalog.gen_random_uuid();
  END IF;
  v_request_fingerprint := md5(jsonb_build_object(
    'caseId', p_case_id, 'changes', p_changes - 'requestKey', 'reasonCode', p_reason_code
  )::text);

  SELECT * INTO v_case FROM public.support_cases WHERE id = p_case_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Support case not found' USING ERRCODE = 'P0002'; END IF;

  INSERT INTO private.support_case_update_requests (request_key, case_id, actor_user_id, request_fingerprint)
  VALUES (v_request_key, p_case_id, p_actor_user_id, v_request_fingerprint)
  ON CONFLICT (request_key) DO NOTHING
  RETURNING request_key INTO v_inserted_request_key;
  IF v_inserted_request_key IS NULL THEN
    SELECT * INTO v_existing_request FROM private.support_case_update_requests WHERE request_key = v_request_key;
    IF v_existing_request.case_id IS DISTINCT FROM p_case_id OR
       v_existing_request.actor_user_id IS DISTINCT FROM p_actor_user_id OR
       v_existing_request.request_fingerprint IS DISTINCT FROM v_request_fingerprint THEN
      RAISE EXCEPTION 'Update request key was already used for a different change' USING ERRCODE = '22023';
    END IF;
    RETURN;
  END IF;

  v_new_status := coalesce(p_changes->>'status', v_case.status);
  v_new_priority := coalesce(p_changes->>'priority', v_case.priority);
  v_new_assignee := CASE WHEN p_changes ? 'assigneeUserId'
    THEN nullif(p_changes->>'assigneeUserId', '')::uuid ELSE v_case.assignee_user_id END;
  IF v_new_status NOT IN ('open', 'in_progress', 'waiting', 'resolved', 'closed') THEN
    RAISE EXCEPTION 'Invalid status' USING ERRCODE = '22023';
  END IF;
  IF v_new_priority NOT IN ('low', 'normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'Invalid priority' USING ERRCODE = '22023';
  END IF;
  IF p_changes ? 'assigneeUserId' AND v_new_assignee IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id = v_new_assignee
  ) THEN
    RAISE EXCEPTION 'Assignee must be an administrator in admin_users' USING ERRCODE = '22023';
  END IF;

  v_old_values := jsonb_build_object(
    'status', v_case.status, 'priority', v_case.priority,
    'assigneeUserId', v_case.assignee_user_id
  );
  v_new_values := jsonb_build_object(
    'status', v_new_status, 'priority', v_new_priority,
    'assigneeUserId', v_new_assignee
  );
  IF v_new_values = v_old_values THEN
    RETURN;
  END IF;

  UPDATE public.support_cases
  SET status = v_new_status,
      priority = v_new_priority,
      assignee_user_id = v_new_assignee,
      updated_at = statement_timestamp(),
      closed_at = CASE
        WHEN v_new_status IN ('resolved', 'closed') THEN coalesce(closed_at, statement_timestamp())
        ELSE NULL
      END
  WHERE id = p_case_id;

  INSERT INTO public.support_case_events (
    case_id, actor_user_id, event_type, reason_code, old_values, new_values
  ) VALUES (p_case_id, p_actor_user_id, 'updated', p_reason_code, v_old_values, v_new_values);
END;
$$;

RESET lock_timeout;
