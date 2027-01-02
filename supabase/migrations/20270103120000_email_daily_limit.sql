-- Large emails continue on their own. When the daily limit is reached, the sender sets
-- resume_at to the next midnight (UTC, which is Ghana time) and a job carries on from there.
ALTER TABLE public.email_campaigns
  ADD COLUMN resume_at timestamptz,
  ADD COLUMN paused_for_limit boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.email_campaigns.resume_at IS
  'When the scheduled job may continue this email. NULL: finished, or started before this column existed, so the job never touches it.';
COMMENT ON COLUMN public.email_campaigns.paused_for_limit IS
  'True while the email waits for the next day because the daily limit was reached.';
CREATE INDEX email_campaigns_resume_idx ON public.email_campaigns (resume_at) WHERE resume_at IS NOT NULL;
-- The sender counts today's emails before each one.
CREATE INDEX email_recipients_sent_at_idx ON public.email_recipients (sent_at) WHERE sent_at IS NOT NULL;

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

-- An email can now wait overnight. Someone who deletes their account meanwhile must not get it.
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
  WHEN (OLD.user_id IS NOT NULL AND NEW.user_id IS NULL AND OLD.delivery_status = 'queued')
  EXECUTE FUNCTION private.skip_email_for_deleted_account();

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
