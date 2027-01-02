-- Campaign totals, recounted under a lock on the campaign. Two sends of the same campaign
-- can overlap, and the slower one must not overwrite newer totals with older counts.
-- The count is a separate statement after the lock, so it sees everything committed before it.
CREATE FUNCTION public.refresh_email_campaign_totals(p_campaign_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_remaining integer;
  v_sent integer;
  v_failed integer;
  v_status text;
BEGIN
  PERFORM 1 FROM public.email_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campaign not found' USING ERRCODE = 'P0002'; END IF;
  SELECT count(*) FILTER (WHERE delivery_status = 'queued'),
         count(*) FILTER (WHERE delivery_status = 'sent'),
         count(*) FILTER (WHERE delivery_status IN ('failed', 'bounced', 'complained'))
  INTO v_remaining, v_sent, v_failed
  FROM public.email_recipients WHERE campaign_id = p_campaign_id;
  v_status := CASE WHEN v_remaining > 0 THEN 'sending' WHEN v_failed = 0 THEN 'sent'
    WHEN v_sent > 0 THEN 'partial_failed' ELSE 'failed' END;
  UPDATE public.email_campaigns
  SET status = v_status, success_count = v_sent, failure_count = v_failed,
      sent_at = CASE WHEN v_remaining = 0 THEN statement_timestamp() END,
      error_message = CASE WHEN v_remaining = 0 AND v_failed > 0 THEN 'One or more emails failed' END
  WHERE id = p_campaign_id;
  RETURN jsonb_build_object('remaining', v_remaining, 'sent', v_sent, 'failed', v_failed, 'status', v_status);
END;
$$;

CREATE FUNCTION public.refresh_sms_campaign_totals(p_campaign_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_remaining integer;
  v_sent integer;
  v_failed integer;
  v_status text;
BEGIN
  PERFORM 1 FROM public.sms_campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campaign not found' USING ERRCODE = 'P0002'; END IF;
  SELECT count(*) FILTER (WHERE delivery_status = 'queued'),
         count(*) FILTER (WHERE delivery_status = 'sent'),
         count(*) FILTER (WHERE delivery_status = 'failed')
  INTO v_remaining, v_sent, v_failed
  FROM public.sms_recipients WHERE campaign_id = p_campaign_id;
  v_status := CASE WHEN v_remaining > 0 THEN 'sending' WHEN v_failed = 0 THEN 'sent'
    WHEN v_sent > 0 THEN 'partial_failed' ELSE 'failed' END;
  UPDATE public.sms_campaigns
  SET status = v_status, success_count = v_sent, failure_count = v_failed,
      sent_at = CASE WHEN v_remaining = 0 THEN statement_timestamp() END
  WHERE id = p_campaign_id;
  RETURN jsonb_build_object('remaining', v_remaining, 'sent', v_sent, 'failed', v_failed, 'status', v_status);
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_email_campaign_totals(uuid), public.refresh_sms_campaign_totals(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_email_campaign_totals(uuid), public.refresh_sms_campaign_totals(uuid)
  TO service_role;
