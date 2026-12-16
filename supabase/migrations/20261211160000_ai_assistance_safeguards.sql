-- AI privacy consent, provider-cost reservations, and scheduled-push delivery ledger.

ALTER TABLE public.ai_user_context
  ADD COLUMN IF NOT EXISTS summary_updated_at timestamptz;
UPDATE public.ai_user_context
SET summary_updated_at = now() - interval '90 days' - interval '1 second'
WHERE summary_updated_at IS NULL;
ALTER TABLE public.ai_user_context
  ALTER COLUMN summary_updated_at SET DEFAULT now(),
  ALTER COLUMN summary_updated_at SET NOT NULL;

CREATE OR REPLACE FUNCTION public.prune_ai_memory_entries(
  p_entries jsonb,
  p_cutoff_epoch_ms bigint
)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(
    entry ORDER BY ordinal
  ), '[]'::jsonb)
  FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(p_entries) = 'array' THEN p_entries ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS items(entry, ordinal)
  WHERE CASE
    WHEN jsonb_typeof(entry) = 'object' AND (entry->>'created_at_ms') ~ '^[0-9]{1,16}$'
      THEN (entry->>'created_at_ms')::bigint
    ELSE 0
  END >= p_cutoff_epoch_ms;
$$;

CREATE TABLE public.ai_privacy_consent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  policy_version text NOT NULL CHECK (length(trim(policy_version)) BETWEEN 1 AND 80),
  event_type text NOT NULL CHECK (event_type IN ('granted', 'withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_privacy_consent_events_user_created_idx
  ON public.ai_privacy_consent_events(user_id, created_at DESC, id DESC);
ALTER TABLE public.ai_privacy_consent_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_privacy_consent_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_privacy_consent_events TO authenticated;
GRANT ALL ON public.ai_privacy_consent_events TO service_role;
CREATE POLICY ai_privacy_consent_events_select_own
  ON public.ai_privacy_consent_events FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE TABLE public.ai_privacy_consents (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  policy_version text NOT NULL CHECK (length(trim(policy_version)) BETWEEN 1 AND 80),
  consented boolean NOT NULL,
  event_id uuid NOT NULL REFERENCES public.ai_privacy_consent_events(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ai_privacy_consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_privacy_consents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_privacy_consents TO authenticated;
GRANT ALL ON public.ai_privacy_consents TO service_role;
CREATE POLICY ai_privacy_consents_select_own
  ON public.ai_privacy_consents FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE TABLE public.ai_cost_reservations (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_month date NOT NULL,
  reserved_usd numeric(12,8) NOT NULL CHECK (reserved_usd > 0),
  actual_usd numeric(12,8),
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'completed', 'released', 'unknown')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_cost_reservations_user_month_status_idx
  ON public.ai_cost_reservations(user_id, usage_month, status);
ALTER TABLE public.ai_cost_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_cost_reservations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_cost_reservations TO service_role;

CREATE TABLE public.ai_monthly_cost_usage (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_month date NOT NULL CHECK (extract(day FROM usage_month) = 1),
  spent_usd numeric(12,8) NOT NULL DEFAULT 0 CHECK (spent_usd >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, usage_month)
);
ALTER TABLE public.ai_monthly_cost_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_monthly_cost_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_monthly_cost_usage TO service_role;

ALTER TABLE public.ai_cost_log ADD COLUMN request_id uuid;
CREATE UNIQUE INDEX ai_cost_log_request_id_uidx
  ON public.ai_cost_log(request_id) WHERE request_id IS NOT NULL;

CREATE TABLE public.ai_notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notification_type text NOT NULL CHECK (notification_type IN ('N-02', 'N-AI-NUDGE')),
  delivery_day date NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed', 'unknown')),
  provider_ticket_id text,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz
);
CREATE INDEX ai_notification_deliveries_user_type_time_idx
  ON public.ai_notification_deliveries(user_id, notification_type, delivered_at DESC)
  WHERE status = 'sent';
CREATE INDEX ai_notification_deliveries_user_day_status_idx
  ON public.ai_notification_deliveries(user_id, delivery_day, status);
ALTER TABLE public.ai_notification_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_notification_deliveries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_notification_deliveries TO service_role;

CREATE OR REPLACE FUNCTION public.set_ai_privacy_consent(
  p_user_id uuid,
  p_policy_version text,
  p_granted boolean
)
RETURNS void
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
  IF p_user_id IS NULL OR p_policy_version IS NULL OR p_granted IS NULL OR length(trim(p_policy_version)) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'invalid_ai_consent';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ai-consent:' || p_user_id::text, 0)
  );

  INSERT INTO public.ai_privacy_consent_events(user_id, policy_version, event_type)
  VALUES (p_user_id, p_policy_version, CASE WHEN p_granted THEN 'granted' ELSE 'withdrawn' END)
  RETURNING id INTO v_event_id;

  INSERT INTO public.ai_privacy_consents(user_id, policy_version, consented, event_id, updated_at)
  VALUES (p_user_id, p_policy_version, p_granted, v_event_id, now())
  ON CONFLICT (user_id) DO UPDATE SET
    policy_version = excluded.policy_version,
    consented = excluded.consented,
    event_id = excluded.event_id,
    updated_at = excluded.updated_at;

  IF NOT p_granted THEN
    DELETE FROM public.ai_chat_history WHERE user_id = p_user_id;
    DELETE FROM public.ai_user_context WHERE user_id = p_user_id;
    DELETE FROM public.ai_analysis_cache WHERE user_id = p_user_id;
    DELETE FROM public.ai_chat_usage_daily WHERE user_id = p_user_id;
    DELETE FROM public.ai_chat_usage_reservations WHERE user_id = p_user_id;
    DELETE FROM public.scheduled_reminders WHERE user_id = p_user_id;
    DELETE FROM public.ai_notification_deliveries
      WHERE user_id = p_user_id AND notification_type = 'N-AI-NUDGE';
    UPDATE public.ai_cost_reservations
      SET status = 'unknown', updated_at = now()
      WHERE user_id = p_user_id AND status = 'reserved'
        AND usage_month = pg_catalog.date_trunc('month', pg_catalog.now())::date;
    DELETE FROM public.ai_cost_reservations
      WHERE user_id = p_user_id
        AND (usage_month <> pg_catalog.date_trunc('month', pg_catalog.now())::date
          OR status IN ('completed', 'released'));
    DELETE FROM public.ai_monthly_cost_usage
      WHERE user_id = p_user_id
        AND usage_month <> pg_catalog.date_trunc('month', pg_catalog.now())::date;
    UPDATE public.ai_cost_log SET user_id = NULL WHERE user_id = p_user_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.persist_ai_content(
  p_user_id uuid,
  p_policy_version text,
  p_content_kind text,
  p_payload jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row record;
  v_expected_consent_event_id uuid;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'service_role_required';
  END IF;
  IF p_user_id IS NULL OR p_policy_version IS NULL OR p_payload IS NULL THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'invalid_ai_content';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ai-consent:' || p_user_id::text, 0)
  );
  BEGIN
    v_expected_consent_event_id := nullif(p_payload->>'expected_consent_event_id', '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN false;
  END;
  IF v_expected_consent_event_id IS NULL THEN
    RETURN false;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.ai_privacy_consents c
    WHERE c.user_id = p_user_id AND c.policy_version = p_policy_version
      AND c.consented = true AND c.event_id = v_expected_consent_event_id
  ) THEN
    RETURN false;
  END IF;

  CASE p_content_kind
    WHEN 'chat_turn' THEN
      IF nullif(p_payload->>'session_id', '') IS NULL
         OR coalesce(jsonb_typeof(p_payload->'user_content'), '') <> 'string'
         OR coalesce(jsonb_typeof(p_payload->'assistant_content'), '') <> 'string' THEN
        RAISE EXCEPTION USING errcode = '22023', message = 'invalid_ai_chat_content';
      END IF;
      INSERT INTO public.ai_chat_history(user_id, session_id, role, content, metadata)
      VALUES (p_user_id, (p_payload->>'session_id')::uuid, 'user', p_payload->>'user_content', coalesce(p_payload->'user_metadata', '{}'::jsonb));
      INSERT INTO public.ai_chat_history(user_id, session_id, role, content, metadata)
      VALUES (p_user_id, (p_payload->>'session_id')::uuid, 'assistant', p_payload->>'assistant_content', coalesce(p_payload->'assistant_metadata', '{}'::jsonb));
    WHEN 'user_context' THEN
      INSERT INTO public.ai_user_context(user_id, context_type, summary, summary_updated_at, preferences, key_facts, session_summaries, updated_at)
      VALUES (
        p_user_id,
        coalesce(nullif(p_payload->>'context_type', ''), 'general'),
        coalesce(p_payload->>'summary', 'User is managing their finances with CediWise AI.'),
        coalesce(nullif(p_payload->>'summary_updated_at', '')::timestamptz, now()),
        coalesce(p_payload->'preferences', '{}'::jsonb),
        coalesce(p_payload->'key_facts', '[]'::jsonb),
        coalesce(p_payload->'session_summaries', '[]'::jsonb),
        now()
      )
      ON CONFLICT (user_id, context_type) DO UPDATE SET
        summary = excluded.summary,
        summary_updated_at = excluded.summary_updated_at,
        preferences = excluded.preferences,
        key_facts = excluded.key_facts,
        session_summaries = excluded.session_summaries,
        updated_at = excluded.updated_at;
    WHEN 'analysis_cache' THEN
      INSERT INTO public.ai_analysis_cache(user_id, cycle_id, analysis_type, input_hash, model_used, result)
      VALUES (
        p_user_id,
        nullif(p_payload->>'cycle_id', '')::uuid,
        coalesce(nullif(p_payload->>'analysis_type', ''), 'budget_summary'),
        p_payload->>'input_hash',
        p_payload->>'model_used',
        p_payload->'result'
      );
    WHEN 'scheduled_reminders' THEN
      FOR v_row IN
        SELECT * FROM jsonb_to_recordset(coalesce(p_payload->'rows', '[]'::jsonb)) AS r(
          title text, body text, deep_link text, scheduled_day text, week_label text
        )
      LOOP
        INSERT INTO public.scheduled_reminders(user_id, title, body, deep_link, scheduled_day, week_label)
        VALUES (p_user_id, v_row.title, v_row.body, v_row.deep_link, v_row.scheduled_day, v_row.week_label)
        ON CONFLICT (user_id, week_label, scheduled_day) DO NOTHING;
      END LOOP;
    ELSE
      RAISE EXCEPTION USING errcode = '22023', message = 'unsupported_ai_content_kind';
  END CASE;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_ai_cost_budget(
  p_user_id uuid,
  p_policy_version text,
  p_request_id uuid,
  p_usage_month date,
  p_reserved_usd numeric,
  p_monthly_cap_usd numeric
)
RETURNS TABLE (allowed boolean, used_usd numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_used numeric(12,8) := 0;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'service_role_required';
  END IF;
  IF p_user_id IS NULL OR p_policy_version IS NULL OR p_request_id IS NULL OR p_usage_month IS NULL OR extract(day FROM p_usage_month) <> 1
     OR p_reserved_usd IS NULL OR p_reserved_usd <= 0
     OR p_monthly_cap_usd IS NULL OR p_monthly_cap_usd <= 0 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'invalid_ai_cost_reservation';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ai-consent:' || p_user_id::text, 0)
  );
  IF NOT EXISTS (
    SELECT 1 FROM public.ai_privacy_consents c
    WHERE c.user_id = p_user_id AND c.policy_version = p_policy_version AND c.consented = true
  ) THEN
    RETURN QUERY SELECT false, 0::numeric;
    RETURN;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ai-cost:' || p_user_id::text || ':' || p_usage_month::text, 0)
  );

  IF EXISTS (SELECT 1 FROM public.ai_cost_reservations r WHERE r.id = p_request_id) THEN
    RETURN QUERY SELECT EXISTS (
      SELECT 1 FROM public.ai_cost_reservations r
      WHERE r.id = p_request_id AND r.user_id = p_user_id AND r.status = 'reserved'
    ), coalesce((SELECT u.spent_usd FROM public.ai_monthly_cost_usage u
      WHERE u.user_id = p_user_id AND u.usage_month = p_usage_month), 0)::numeric;
    RETURN;
  END IF;

  SELECT coalesce((SELECT u.spent_usd FROM public.ai_monthly_cost_usage u
    WHERE u.user_id = p_user_id AND u.usage_month = p_usage_month), 0) + coalesce((
    SELECT sum(r.reserved_usd) FROM public.ai_cost_reservations r
    WHERE r.user_id = p_user_id AND r.usage_month = p_usage_month AND r.status IN ('reserved', 'unknown')
  ), 0)
    INTO v_used;

  IF v_used + p_reserved_usd > p_monthly_cap_usd THEN
    RETURN QUERY SELECT false, v_used;
    RETURN;
  END IF;

  INSERT INTO public.ai_cost_reservations(id, user_id, usage_month, reserved_usd)
  VALUES (p_request_id, p_user_id, p_usage_month, p_reserved_usd);
  RETURN QUERY SELECT true, v_used + p_reserved_usd;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_ai_cost_reservation(
  p_request_id uuid,
  p_endpoint text,
  p_model text,
  p_input_tokens integer,
  p_output_tokens integer,
  p_actual_usd numeric,
  p_response_time_ms integer,
  p_status text DEFAULT 'success'
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reservation public.ai_cost_reservations%ROWTYPE;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'service_role_required';
  END IF;
  IF p_request_id IS NULL OR p_endpoint IS NULL OR p_model IS NULL
     OR p_actual_usd IS NULL OR p_actual_usd < 0
     OR p_status IS NULL OR p_status NOT IN ('success', 'error') THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'invalid_ai_cost_settlement';
  END IF;

  SELECT * INTO v_reservation FROM public.ai_cost_reservations r
  WHERE r.id = p_request_id AND r.status IN ('reserved', 'unknown');
  IF NOT FOUND THEN RETURN false; END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ai-consent:' || v_reservation.user_id::text, 0)
  );
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ai-cost:' || v_reservation.user_id::text || ':' || v_reservation.usage_month::text, 0)
  );

  SELECT * INTO v_reservation FROM public.ai_cost_reservations r
  WHERE r.id = p_request_id AND r.status IN ('reserved', 'unknown') FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  INSERT INTO public.ai_cost_log(
    request_id, user_id, endpoint, model, input_tokens, output_tokens,
    cost_usd, response_time_ms, status
  ) SELECT
    p_request_id,
    CASE WHEN EXISTS (
      SELECT 1 FROM public.ai_privacy_consents c
      WHERE c.user_id = v_reservation.user_id AND c.consented = true
    ) THEN v_reservation.user_id ELSE NULL END,
    p_endpoint, p_model, p_input_tokens, p_output_tokens,
    p_actual_usd, p_response_time_ms, p_status
  ON CONFLICT (request_id) WHERE request_id IS NOT NULL DO NOTHING;

  INSERT INTO public.ai_monthly_cost_usage(user_id, usage_month, spent_usd, updated_at)
  VALUES (v_reservation.user_id, v_reservation.usage_month, p_actual_usd, now())
  ON CONFLICT (user_id, usage_month) DO UPDATE SET
    spent_usd = public.ai_monthly_cost_usage.spent_usd + excluded.spent_usd,
    updated_at = excluded.updated_at;

  UPDATE public.ai_cost_reservations
  SET status = 'completed', actual_usd = p_actual_usd, updated_at = now()
  WHERE id = p_request_id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_ai_cost_reservation(p_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_released boolean;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'service_role_required';
  END IF;
  UPDATE public.ai_cost_reservations
  SET status = 'released', updated_at = now()
  WHERE id = p_request_id AND status = 'reserved';
  v_released := FOUND;
  RETURN v_released;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_ai_notification_delivery(
  p_user_id uuid,
  p_notification_type text,
  p_delivery_day date,
  p_cooldown_hours integer,
  p_daily_cap integer,
  p_policy_version text DEFAULT NULL,
  p_consent_event_id uuid DEFAULT NULL
)
RETURNS TABLE (allowed boolean, delivery_id uuid, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_delivery_id uuid;
  v_count integer;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'service_role_required';
  END IF;
  IF p_user_id IS NULL OR p_notification_type IS NULL OR p_notification_type NOT IN ('N-02', 'N-AI-NUDGE')
     OR p_delivery_day IS NULL OR p_cooldown_hours IS NULL OR p_cooldown_hours < 1
     OR p_daily_cap IS NULL OR p_daily_cap < 1 THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'invalid_notification_claim';
  END IF;

  IF p_notification_type = 'N-AI-NUDGE' THEN
    IF p_policy_version IS NULL OR length(trim(p_policy_version)) NOT BETWEEN 1 AND 80 OR p_consent_event_id IS NULL THEN
      RAISE EXCEPTION USING errcode = '22023', message = 'ai_policy_version_required';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('ai-consent:' || p_user_id::text, 0)
    );
    IF NOT EXISTS (
      SELECT 1 FROM public.ai_privacy_consents c
      WHERE c.user_id = p_user_id AND c.policy_version = p_policy_version
        AND c.consented = true AND c.event_id = p_consent_event_id
    ) THEN
      RETURN QUERY SELECT false, NULL::uuid, 'consent';
      RETURN;
    END IF;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ai-push:' || p_user_id::text, 0)
  );

  UPDATE public.ai_notification_deliveries
  SET status = 'unknown', error_code = 'provider_outcome_unknown'
  WHERE user_id = p_user_id AND status = 'pending' AND created_at < now() - interval '15 minutes';

  IF EXISTS (
    SELECT 1 FROM public.ai_notification_deliveries d
    WHERE d.user_id = p_user_id AND d.notification_type = p_notification_type
      AND ((d.status = 'sent' AND d.delivered_at >= now() - make_interval(hours => p_cooldown_hours))
        OR (d.status IN ('pending', 'unknown') AND d.created_at >= now() - make_interval(hours => p_cooldown_hours)))
  ) THEN
    RETURN QUERY SELECT false, NULL::uuid, 'cooldown';
    RETURN;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.ai_notification_deliveries d
  WHERE d.user_id = p_user_id AND d.delivery_day = p_delivery_day
    AND (d.status = 'sent' OR (d.status IN ('pending', 'unknown') AND d.created_at >= now() - make_interval(hours => p_cooldown_hours)));
  IF v_count >= p_daily_cap THEN
    RETURN QUERY SELECT false, NULL::uuid, 'daily_cap';
    RETURN;
  END IF;

  INSERT INTO public.ai_notification_deliveries(user_id, notification_type, delivery_day)
  VALUES (p_user_id, p_notification_type, p_delivery_day)
  RETURNING id INTO v_delivery_id;
  RETURN QUERY SELECT true, v_delivery_id, NULL::text;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_ai_notification_delivery(
  p_delivery_id uuid,
  p_outcome text,
  p_provider_ticket_id text DEFAULT NULL,
  p_error_code text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'service_role_required';
  END IF;
  IF p_delivery_id IS NULL OR p_outcome IS NULL OR p_outcome NOT IN ('sent', 'failed', 'unknown') THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'invalid_notification_delivery';
  END IF;
  IF p_outcome = 'sent' AND nullif(trim(p_provider_ticket_id), '') IS NULL THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'provider_ticket_required';
  END IF;

  UPDATE public.ai_notification_deliveries
  SET status = p_outcome,
      provider_ticket_id = CASE WHEN p_outcome = 'sent' THEN left(p_provider_ticket_id, 200) ELSE NULL END,
      error_code = CASE WHEN p_outcome = 'sent' THEN NULL ELSE left(coalesce(p_error_code, p_outcome), 80) END,
      delivered_at = CASE WHEN p_outcome = 'sent' THEN now() ELSE NULL END
  WHERE id = p_delivery_id AND status = 'pending';
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.set_ai_privacy_consent(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.persist_ai_content(uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prune_ai_memory_entries(jsonb, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_ai_cost_budget(uuid, text, uuid, date, numeric, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_ai_cost_reservation(uuid, text, text, integer, integer, numeric, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_ai_cost_reservation(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_ai_notification_delivery(uuid, text, date, integer, integer, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_ai_notification_delivery(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_ai_privacy_consent(uuid, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.persist_ai_content(uuid, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.prune_ai_memory_entries(jsonb, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_ai_cost_budget(uuid, text, uuid, date, numeric, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_ai_cost_reservation(uuid, text, text, integer, integer, numeric, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_ai_cost_reservation(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_ai_notification_delivery(uuid, text, date, integer, integer, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_ai_notification_delivery(uuid, text, text, text) TO service_role;

DO $migration$
BEGIN
  PERFORM cron.schedule(
    'ai-user-context-cleanup',
    '0 2 * * *',
    $job$ DELETE FROM public.ai_user_context WHERE updated_at < now() - interval '90 days' $job$
  );
  PERFORM cron.schedule(
    'ai-cost-and-push-ledger-cleanup',
    '0 3 * * *',
    $job$
      DO $cleanup$
      BEGIN
        UPDATE public.ai_user_context c SET
          summary = CASE WHEN c.summary_updated_at < now() - interval '90 days' THEN '' ELSE c.summary END,
          preferences = public.prune_ai_memory_entries(
            c.preferences,
            floor(extract(epoch FROM (now() - interval '90 days')) * 1000)::bigint
          ),
          key_facts = public.prune_ai_memory_entries(
            c.key_facts,
            floor(extract(epoch FROM (now() - interval '90 days')) * 1000)::bigint
          ),
          session_summaries = public.prune_ai_memory_entries(
            c.session_summaries,
            floor(extract(epoch FROM (now() - interval '90 days')) * 1000)::bigint
          )
        WHERE c.updated_at >= now() - interval '90 days';
        DELETE FROM public.ai_cost_log WHERE created_at < now() - interval '90 days';
        DELETE FROM public.ai_chat_history WHERE created_at < now() - interval '90 days';
        DELETE FROM public.ai_cost_reservations WHERE created_at < now() - interval '90 days';
        DELETE FROM public.ai_notification_deliveries WHERE created_at < now() - interval '90 days';
        DELETE FROM public.ai_chat_usage_daily WHERE usage_date < current_date - 90;
        DELETE FROM public.ai_chat_usage_reservations WHERE created_at < now() - interval '90 days';
        DELETE FROM public.ai_monthly_cost_usage
          WHERE usage_month < pg_catalog.date_trunc('month', current_date)::date;
        DELETE FROM public.ai_user_context WHERE updated_at < now() - interval '90 days';
      END
      $cleanup$;
    $job$
  );
  PERFORM cron.schedule(
    'ai-generated-reminder-cleanup',
    '0 4 * * *',
    $job$ DELETE FROM public.scheduled_reminders WHERE created_at < now() - interval '90 days' $job$
  );
END;
$migration$;

COMMENT ON TABLE public.ai_privacy_consent_events IS
  'Versioned opt-in evidence for sending a user’s financial context to the AI provider.';
COMMENT ON TABLE public.ai_cost_reservations IS
  'Service-only monthly provider-cost reservations that enforce the configured per-user spend ceiling atomically.';
COMMENT ON TABLE public.ai_notification_deliveries IS
  'Service-only AI and cash-flow push claims used for per-type cooldowns, daily caps, and retry-safe delivery.';
