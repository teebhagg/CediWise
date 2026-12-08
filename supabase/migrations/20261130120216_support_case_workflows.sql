CREATE TABLE public.support_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  feedback_id uuid REFERENCES public.feedback(id) ON DELETE SET NULL,
  website_report_id uuid REFERENCES public.website_reports(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'waiting', 'resolved', 'closed')),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assignee_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason_code text NOT NULL
    CHECK (reason_code IN ('support_request', 'billing_question', 'account_access', 'technical_issue', 'feature_question', 'data_request', 'other')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  closed_at timestamptz,
  creation_key uuid NOT NULL UNIQUE,
  creation_fingerprint text NOT NULL
);

CREATE UNIQUE INDEX support_cases_feedback_unique
  ON public.support_cases(feedback_id) WHERE feedback_id IS NOT NULL;
CREATE UNIQUE INDEX support_cases_website_report_unique
  ON public.support_cases(website_report_id) WHERE website_report_id IS NOT NULL;
CREATE INDEX support_cases_status_created_idx
  ON public.support_cases(status, created_at DESC, id DESC);
CREATE INDEX support_cases_assignee_status_idx
  ON public.support_cases(assignee_user_id, status, created_at DESC, id DESC);

CREATE TABLE public.support_case_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.support_cases(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('created', 'updated')),
  reason_code text NOT NULL
    CHECK (reason_code IN ('support_request', 'billing_question', 'account_access', 'technical_issue', 'feature_question', 'data_request', 'other')),
  old_values jsonb,
  new_values jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX support_case_events_case_created_idx
  ON public.support_case_events(case_id, created_at DESC, id DESC);

ALTER TABLE public.support_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_case_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_cases, public.support_case_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.support_cases, public.support_case_events FROM service_role;
GRANT SELECT ON public.support_cases, public.support_case_events TO service_role;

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
       v_existing.creation_fingerprint IS DISTINCT FROM p_creation_fingerprint THEN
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
  IF v_new_assignee IS NOT NULL AND NOT EXISTS (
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
    RAISE EXCEPTION 'No case values changed' USING ERRCODE = '22023';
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

CREATE OR REPLACE FUNCTION public.admin_create_support_case(
  p_user_id uuid,
  p_feedback_id uuid,
  p_website_report_id uuid,
  p_priority text,
  p_reason_code text,
  p_actor_user_id uuid,
  p_creation_key uuid
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.admin_create_support_case(
    p_user_id, p_feedback_id, p_website_report_id, p_priority, p_reason_code, p_actor_user_id, p_creation_key
  );
$$;

CREATE OR REPLACE FUNCTION public.admin_update_support_case(
  p_case_id uuid,
  p_changes jsonb,
  p_reason_code text,
  p_actor_user_id uuid
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.admin_update_support_case(p_case_id, p_changes, p_reason_code, p_actor_user_id);
$$;

CREATE OR REPLACE FUNCTION private.purge_expired_support_cases()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted bigint;
BEGIN
  DELETE FROM public.support_cases
  WHERE closed_at IS NOT NULL
    AND closed_at <= statement_timestamp() - interval '12 months';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION private.admin_create_support_case(uuid, uuid, uuid, text, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.admin_update_support_case(uuid, jsonb, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.purge_expired_support_cases() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_create_support_case(uuid, uuid, uuid, text, text, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_support_case(uuid, jsonb, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.admin_create_support_case(uuid, uuid, uuid, text, text, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION private.admin_update_support_case(uuid, jsonb, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_create_support_case(uuid, uuid, uuid, text, text, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_support_case(uuid, jsonb, text, uuid) TO service_role;

DO $$
DECLARE
  v_job_id bigint;
BEGIN
  SELECT jobid INTO v_job_id FROM cron.job WHERE jobname = 'purge-expired-support-cases';
  IF v_job_id IS NOT NULL THEN PERFORM cron.unschedule(v_job_id); END IF;
  PERFORM cron.schedule(
    'purge-expired-support-cases',
    '0 3 * * *',
    'SELECT private.purge_expired_support_cases();'
  );
END;
$$;
