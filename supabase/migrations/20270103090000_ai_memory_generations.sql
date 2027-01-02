-- Clearing or removing AI memory now also stops saves that were already being worked out.
-- A chat reads memory, asks the model, then saves the merged result. Something forgotten in between
-- was written back. Each forget raises this number, and a save is refused if the number has changed
-- since its memory was read. Kept apart from ai_user_context, whose row is deleted by "Clear all".
BEGIN;

CREATE TABLE public.ai_memory_generations (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  generation bigint NOT NULL DEFAULT 0
);
ALTER TABLE public.ai_memory_generations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_memory_generations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ai_memory_generations TO service_role;

CREATE OR REPLACE FUNCTION public.forget_ai_memory(p_value text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'authentication_required';
  END IF;
  -- Same lock as persist_ai_content.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ai-consent:' || auth.uid()::text, 0)
  );
  -- Saves already being worked out in the background are refused from here on.
  INSERT INTO public.ai_memory_generations AS g (user_id, generation) VALUES (auth.uid(), 1)
  ON CONFLICT (user_id) DO UPDATE SET generation = g.generation + 1;
  IF p_value IS NULL THEN
    DELETE FROM public.ai_user_context WHERE user_id = auth.uid();
    RETURN;
  END IF;
  UPDATE public.ai_user_context c SET
    -- The summary is free text that may repeat the removed item.
    summary = '',
    preferences = public.remove_ai_memory_entry(c.preferences, p_value),
    key_facts = public.remove_ai_memory_entry(c.key_facts, p_value),
    session_summaries = public.remove_ai_memory_entry(c.session_summaries, p_value)
  WHERE c.user_id = auth.uid();
END;
$$;

-- Same as 20261211160000, plus the generation check. Saves that send no generation are still accepted.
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
      -- Worked out from memory the person has since cleared or removed something from.
      IF p_payload ? 'expected_memory_generation' AND (p_payload->>'expected_memory_generation')::bigint IS DISTINCT FROM
         coalesce((SELECT g.generation FROM public.ai_memory_generations g WHERE g.user_id = p_user_id), 0) THEN
        RETURN false;
      END IF;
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

COMMIT;
