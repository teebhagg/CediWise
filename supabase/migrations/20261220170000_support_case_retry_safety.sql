CREATE OR REPLACE FUNCTION private.admin_create_support_case(
  p_user_id uuid,
  p_feedback_id uuid,
  p_website_report_id uuid,
  p_priority text,
  p_reason_code text,
  p_actor_user_id uuid,
  p_creation_key uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_case_id uuid;
  v_existing public.support_cases%ROWTYPE;
  v_creation_fingerprint text;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;
  IF p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Actor is required' USING ERRCODE = '22023';
  END IF;
  IF p_creation_key IS NULL THEN
    RAISE EXCEPTION 'Creation key is required' USING ERRCODE = '22023';
  END IF;
  IF p_user_id IS NULL AND p_feedback_id IS NULL AND p_website_report_id IS NULL THEN
    RAISE EXCEPTION 'A user or source record is required' USING ERRCODE = '22023';
  END IF;
  IF p_priority NOT IN ('low', 'normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'Invalid priority' USING ERRCODE = '22023';
  END IF;
  IF p_reason_code NOT IN ('support_request', 'billing_question', 'account_access', 'technical_issue', 'feature_question', 'data_request', 'other') THEN
    RAISE EXCEPTION 'Invalid reason code' USING ERRCODE = '22023';
  END IF;

  v_creation_fingerprint := md5(jsonb_build_object(
    'userId', p_user_id,
    'feedbackId', p_feedback_id,
    'websiteReportId', p_website_report_id,
    'priority', p_priority,
    'reasonCode', p_reason_code
  )::text);

  SELECT * INTO v_existing FROM public.support_cases WHERE creation_key = p_creation_key;
  IF FOUND THEN
    IF v_existing.created_by IS DISTINCT FROM p_actor_user_id OR
       v_existing.creation_fingerprint IS DISTINCT FROM v_creation_fingerprint THEN
      RAISE EXCEPTION 'Creation key was already used for a different support case' USING ERRCODE = '22023';
    END IF;
    RETURN v_existing.id;
  END IF;

  INSERT INTO public.support_cases (
    user_id, feedback_id, website_report_id, priority, reason_code, created_by, creation_key, creation_fingerprint
  ) VALUES (
    p_user_id, p_feedback_id, p_website_report_id, p_priority, p_reason_code, p_actor_user_id, p_creation_key, v_creation_fingerprint
  ) ON CONFLICT (creation_key) DO NOTHING RETURNING id INTO v_case_id;

  IF v_case_id IS NULL THEN
    SELECT * INTO v_existing FROM public.support_cases WHERE creation_key = p_creation_key;
    IF v_existing.created_by IS DISTINCT FROM p_actor_user_id OR
       v_existing.creation_fingerprint IS DISTINCT FROM v_creation_fingerprint THEN
      RAISE EXCEPTION 'Creation key was already used for a different support case' USING ERRCODE = '22023';
    END IF;
    RETURN v_existing.id;
  END IF;

  INSERT INTO public.support_case_events (
    case_id, actor_user_id, event_type, reason_code, new_values
  ) VALUES (
    v_case_id, p_actor_user_id, 'created', p_reason_code,
    jsonb_build_object('status', 'open', 'priority', p_priority, 'assigneeUserId', NULL)
  );
  RETURN v_case_id;
END;
$$;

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
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;
  IF p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Actor is required' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_changes) <> 'object' OR p_changes = '{}'::jsonb OR
     EXISTS (SELECT 1 FROM jsonb_object_keys(p_changes) AS k(key)
       WHERE key NOT IN ('status', 'priority', 'assigneeUserId')) THEN
    RAISE EXCEPTION 'Invalid case changes' USING ERRCODE = '22023';
  END IF;
  IF p_reason_code NOT IN ('support_request', 'billing_question', 'account_access', 'technical_issue', 'feature_question', 'data_request', 'other') THEN
    RAISE EXCEPTION 'Invalid reason code' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_case FROM public.support_cases WHERE id = p_case_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Support case not found' USING ERRCODE = 'P0002'; END IF;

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

