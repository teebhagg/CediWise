-- 1. Lets a user record, once, what they did with an action the AI proposed.
-- 2. Keeps facts and preferences the user told the AI until they remove them.
--    Chat summaries and cycle insights still expire after 90 days.
-- 3. Lets a user remove one remembered item or clear everything.

-- Returns 'ok' when the status changed, the current status when it had already changed,
-- or 'missing' when this user has no such action.
CREATE OR REPLACE FUNCTION public.set_ai_action_status(p_action_id uuid, p_status text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row_id uuid;
  v_raw text;
  v_content jsonb;
  v_current text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'authentication_required';
  END IF;
  IF p_action_id IS NULL OR p_status IS NULL OR p_status NOT IN ('pending', 'applied', 'skipped', 'undone') THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'invalid_ai_action_status';
  END IF;

  -- The row lock makes two confirmations of the same action take turns.
  SELECT h.id, h.content INTO v_row_id, v_raw
  FROM public.ai_chat_history h
  WHERE h.user_id = auth.uid() AND h.role = 'assistant'
    AND (h.id = p_action_id OR h.metadata->>'action_id' = p_action_id::text)
  LIMIT 1
  FOR UPDATE;
  IF v_row_id IS NULL THEN
    RETURN 'missing';
  END IF;
  -- Older replies can be plain text.
  BEGIN
    v_content := v_raw::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN 'missing';
  END;
  IF v_content->>'type' IS DISTINCT FROM 'action' THEN
    RETURN 'missing';
  END IF;

  v_current := coalesce(v_content->>'status', 'pending');
  -- 'applied' back to 'pending' releases an action that failed before anything was saved.
  IF NOT ((v_current = 'pending' AND p_status IN ('applied', 'skipped'))
       OR (v_current = 'applied' AND p_status IN ('pending', 'undone'))) THEN
    RETURN v_current;
  END IF;

  UPDATE public.ai_chat_history
  SET content = (v_content || pg_catalog.jsonb_build_object('status', p_status))::text
  WHERE id = v_row_id;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.set_ai_action_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_ai_action_status(uuid, text) TO authenticated;

-- p_value: the remembered text to remove, or NULL to clear everything.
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

CREATE OR REPLACE FUNCTION public.remove_ai_memory_entry(p_entries jsonb, p_value text)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(entry ORDER BY ordinal), '[]'::jsonb)
  FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(p_entries) = 'array' THEN p_entries ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS items(entry, ordinal)
  WHERE lower(btrim(coalesce(entry->>'value', entry#>>'{}'))) <> lower(btrim(p_value));
$$;
REVOKE ALL ON FUNCTION public.remove_ai_memory_entry(jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.forget_ai_memory(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.forget_ai_memory(text) TO authenticated;

DO $migration$
BEGIN
  -- Deleted whole rows after 90 quiet days, including lasting facts.
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'ai-user-context-cleanup';
  -- Same job as 20261211160000, except that facts, preferences and the row itself are kept.
  PERFORM cron.schedule(
    'ai-cost-and-push-ledger-cleanup',
    '0 3 * * *',
    $job$
      DO $cleanup$
      BEGIN
        UPDATE public.ai_user_context c SET
          summary = CASE WHEN c.summary_updated_at < now() - interval '90 days' THEN '' ELSE c.summary END,
          session_summaries = public.prune_ai_memory_entries(
            c.session_summaries,
            floor(extract(epoch FROM (now() - interval '90 days')) * 1000)::bigint
          );
        DELETE FROM public.ai_cost_log WHERE created_at < now() - interval '90 days';
        DELETE FROM public.ai_chat_history WHERE created_at < now() - interval '90 days';
        DELETE FROM public.ai_cost_reservations WHERE created_at < now() - interval '90 days';
        DELETE FROM public.ai_notification_deliveries WHERE created_at < now() - interval '90 days';
        DELETE FROM public.ai_chat_usage_daily WHERE usage_date < current_date - 90;
        DELETE FROM public.ai_chat_usage_reservations WHERE created_at < now() - interval '90 days';
        DELETE FROM public.ai_monthly_cost_usage
          WHERE usage_month < pg_catalog.date_trunc('month', current_date)::date;
      END
      $cleanup$;
    $job$
  );
END;
$migration$;
