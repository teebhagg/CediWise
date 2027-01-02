-- Large emails continue on their own. When the daily limit is reached, the sender sets
-- resume_at to the next midnight (UTC, which is Ghana time) and a job carries on from there.
ALTER TABLE public.email_campaigns
  ADD COLUMN resume_at timestamptz,
  ADD COLUMN paused_for_limit boolean NOT NULL DEFAULT false,
  ADD COLUMN stopped_at timestamptz;
COMMENT ON COLUMN public.email_campaigns.resume_at IS
  'When the scheduled job may continue this email. NULL: finished, or started before this column existed, so the job never touches it.';
COMMENT ON COLUMN public.email_campaigns.paused_for_limit IS
  'True while the email waits for the next day because the daily limit was reached.';
COMMENT ON COLUMN public.email_campaigns.stopped_at IS
  'When an admin stopped this email. Cleared if an admin retries its failures.';
CREATE INDEX email_campaigns_resume_idx ON public.email_campaigns (resume_at) WHERE resume_at IS NOT NULL;
ALTER TABLE public.email_recipients ADD COLUMN claimed_at timestamptz;
COMMENT ON COLUMN public.email_recipients.claimed_at IS
  'When this email took its place in the daily limit. Cleared if the provider refused it.';
-- Emails sent before claimed_at existed are counted by sent_at.
CREATE INDEX email_recipients_daily_count_idx ON public.email_recipients ((coalesce(claimed_at, sent_at)))
  WHERE coalesce(claimed_at, sent_at) IS NOT NULL;

CREATE OR REPLACE FUNCTION public.refresh_email_campaign_totals(p_campaign_id uuid)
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
  -- Nobody reached is a failure, even when everyone was skipped.
  v_status := CASE WHEN v_remaining > 0 THEN 'sending' WHEN v_sent = 0 THEN 'failed'
    WHEN v_failed = 0 THEN 'sent' ELSE 'partial_failed' END;
  UPDATE public.email_campaigns
  SET status = v_status, success_count = v_sent, failure_count = v_failed,
      sent_at = CASE WHEN v_remaining = 0 THEN statement_timestamp() END,
      resume_at = CASE WHEN v_remaining > 0 THEN resume_at END,
      paused_for_limit = paused_for_limit AND v_remaining > 0,
      error_message = CASE WHEN v_remaining = 0 AND v_failed > 0 THEN 'One or more emails failed' END
  WHERE id = p_campaign_id;
  RETURN jsonb_build_object('remaining', v_remaining, 'sent', v_sent, 'failed', v_failed, 'status', v_status);
END;
$$;

-- An email can now wait overnight. Someone who deletes their account meanwhile must not get it,
-- nor a later retry. A send in progress (outcome_unknown) is settled by requeue_refused_email.
CREATE FUNCTION private.skip_email_for_deleted_account()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.delivery_status := 'suppressed';
  NEW.error_code := 'account_deleted';
  NEW.error_message := 'Not sent: this account was deleted before the email went out.';
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.skip_email_for_deleted_account() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER email_recipients_account_deleted
  BEFORE UPDATE OF user_id ON public.email_recipients
  FOR EACH ROW
  WHEN (OLD.user_id IS NOT NULL AND NEW.user_id IS NULL AND (
    OLD.delivery_status = 'queued'
    OR (OLD.delivery_status = 'failed' AND OLD.error_code IS DISTINCT FROM 'outcome_unknown')
  ))
  EXECUTE FUNCTION private.skip_email_for_deleted_account();

-- Takes one person off the queue, just before their email is sent. Counting and claiming happen
-- under one lock, so two emails sent at the same time share a single daily limit.
-- Returns claimed, limit (today is used up) or taken (no longer pending).
CREATE FUNCTION public.claim_email_recipient(p_recipient_id uuid, p_daily_limit integer, p_day_start timestamptz, p_now timestamptz)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('email_daily_limit', 0));
  IF p_daily_limit IS NOT NULL AND (
    SELECT count(*) FROM public.email_recipients WHERE coalesce(claimed_at, sent_at) >= p_day_start
  ) >= p_daily_limit THEN
    RETURN 'limit';
  END IF;
  -- Until a result is saved, a crash leaves an explicit unknown outcome instead of a silent resend.
  UPDATE public.email_recipients
  SET delivery_status = 'failed', error_code = 'outcome_unknown',
      error_message = 'Sending started but no result was recorded.', claimed_at = p_now
  WHERE id = p_recipient_id AND delivery_status = 'queued';
  RETURN CASE WHEN FOUND THEN 'claimed' ELSE 'taken' END;
END;
$$;

-- Stopping and putting someone back in the queue both lock the campaign first, so a send in
-- progress cannot bring back an email that an admin has just stopped.
CREATE FUNCTION public.stop_email_campaign(p_campaign_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_stopped integer;
BEGIN
  UPDATE public.email_campaigns SET stopped_at = statement_timestamp() WHERE id = p_campaign_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campaign not found' USING ERRCODE = 'P0002'; END IF;
  UPDATE public.email_recipients
  SET delivery_status = 'suppressed', error_code = 'stopped', error_message = 'Not sent: an admin stopped this email.'
  WHERE campaign_id = p_campaign_id AND delivery_status = 'queued';
  GET DIAGNOSTICS v_stopped = ROW_COUNT;
  PERFORM public.refresh_email_campaign_totals(p_campaign_id);
  RETURN v_stopped;
END;
$$;

-- Resend refused the email because of a limit, so nothing was sent. The person waits for another
-- try, unless the email was stopped or their account was deleted during the request.
CREATE FUNCTION public.requeue_refused_email(p_recipient_id uuid, p_user_id uuid, p_error_code text)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_campaign_id uuid;
  v_stopped boolean;
  v_user_id uuid;
BEGIN
  SELECT campaign_id INTO v_campaign_id FROM public.email_recipients WHERE id = p_recipient_id;
  SELECT stopped_at IS NOT NULL INTO v_stopped FROM public.email_campaigns WHERE id = v_campaign_id FOR UPDATE;
  SELECT user_id INTO v_user_id FROM public.email_recipients
  WHERE id = p_recipient_id AND delivery_status = 'failed' AND error_code = 'outcome_unknown' FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- Nothing was sent, so its place in today's limit is free again.
  UPDATE public.email_recipients SET claimed_at = NULL WHERE id = p_recipient_id;
  IF p_user_id IS NOT NULL AND v_user_id IS NULL THEN
    UPDATE public.email_recipients
    SET delivery_status = 'suppressed', error_code = 'account_deleted',
        error_message = 'Not sent: this account was deleted before the email went out.'
    WHERE id = p_recipient_id;
    RETURN 'suppressed';
  ELSIF v_stopped THEN
    UPDATE public.email_recipients
    SET delivery_status = 'suppressed', error_code = 'stopped', error_message = 'Not sent: an admin stopped this email.'
    WHERE id = p_recipient_id;
    RETURN 'suppressed';
  END IF;
  UPDATE public.email_recipients
  SET delivery_status = 'queued', error_code = p_error_code, error_message = NULL
  WHERE id = p_recipient_id;
  RETURN 'queued';
END;
$$;
REVOKE ALL ON FUNCTION public.claim_email_recipient(uuid, integer, timestamptz, timestamptz), public.stop_email_campaign(uuid), public.requeue_refused_email(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_recipient(uuid, integer, timestamptz, timestamptz), public.stop_email_campaign(uuid), public.requeue_refused_email(uuid, uuid, text)
  TO service_role;

-- Uses the Vault secrets described in 20261231170000_push_receipts.sql, and does nothing until
-- both exist. Starts at two minutes past, so midnight has passed for the email provider too.
SELECT cron.schedule(
  'resume-email-campaigns',
  '2-59/5 * * * *',
  $job$
  SELECT net.http_post(
    url := project.decrypted_secret || '/functions/v1/resume-email-campaigns',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-internal-service-token', token.decrypted_secret
    ),
    timeout_milliseconds := 150000
  )
  FROM vault.decrypted_secrets project, vault.decrypted_secrets token
  WHERE project.name = 'project_url' AND token.name = 'cron_secret'
    AND EXISTS (
      SELECT 1 FROM public.email_campaigns
      WHERE resume_at <= now() AND status IN ('queued', 'sending')
    );
  $job$
);
