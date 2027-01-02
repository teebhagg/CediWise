-- Confirming an AI proposal now has two steps. A phone first claims it ('applying'), then saves the
-- change, then marks it 'applied'. Before, the claim itself was 'applied', so a lost reply or a closed
-- app left a change marked as done that was never saved.
-- The claim is a random ID kept on the phone that made it. Only that phone can carry on or release it.
BEGIN;

DROP FUNCTION public.set_ai_action_status(uuid, text);

-- Returns 'ok' when the status is now the one asked for, the current status when that change is
-- not allowed, or 'missing' when this user has no such action.
CREATE FUNCTION public.set_ai_action_status(p_action_id uuid, p_status text, p_claim uuid DEFAULT NULL)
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
  v_mine boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'authentication_required';
  END IF;
  IF p_action_id IS NULL OR p_status IS NULL OR p_status NOT IN ('pending', 'applying', 'applied', 'skipped', 'undone')
     OR (p_status = 'applying' AND p_claim IS NULL) THEN
    RAISE EXCEPTION USING errcode = '22023', message = 'invalid_ai_action_status';
  END IF;

  -- The row lock makes two confirmations of the same action take turns.
  SELECT h.id, h.content, h.metadata->>'action_claim' IS NOT DISTINCT FROM p_claim::text
    INTO v_row_id, v_raw, v_mine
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
  v_mine := v_mine AND p_claim IS NOT NULL;
  -- Repeating a claim is allowed, because its first reply may have been lost.
  IF NOT ((v_current = 'pending' AND p_status IN ('applying', 'skipped'))
       OR (v_current = 'applying' AND v_mine)
       OR (v_current = 'applied' AND p_status = 'undone')) THEN
    RETURN v_current;
  END IF;

  UPDATE public.ai_chat_history
  SET content = (v_content || pg_catalog.jsonb_build_object('status', p_status))::text,
      metadata = CASE WHEN p_status = 'applying'
        THEN coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object('action_claim', p_claim)
        ELSE metadata - 'action_claim' END
  WHERE id = v_row_id;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.set_ai_action_status(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_ai_action_status(uuid, text, uuid) TO authenticated;

COMMIT;
