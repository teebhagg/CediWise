-- What Apple or Google said about each push after Expo accepted it. Expo offers these
-- receipts from about 15 minutes after sending and deletes them after 24 hours.
ALTER TABLE public.announcement_deliveries
  ADD COLUMN receipt_status text CHECK (receipt_status IN ('ok', 'error')),
  ADD COLUMN receipt_error_code text;
COMMENT ON COLUMN public.announcement_deliveries.receipt_status IS
  'ok: Apple or Google took the message. error: they refused it. NULL: not checked yet, or the receipt expired. None of these confirm that it was displayed.';
CREATE INDEX announcement_deliveries_awaiting_receipt_idx
  ON public.announcement_deliveries (updated_at)
  WHERE status = 'accepted' AND receipt_status IS NULL AND provider_ticket_id IS NOT NULL;

-- Operator setup, shared with the subscription janitor (the job does nothing until both exist):
--   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--   select vault.create_secret('<same value as the CRON_SECRET function secret>', 'cron_secret');
CREATE EXTENSION IF NOT EXISTS pg_net;
SELECT cron.schedule(
  'check-push-receipts',
  '*/30 * * * *',
  $job$
  SELECT net.http_post(
    url := project.decrypted_secret || '/functions/v1/check-push-receipts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-internal-service-token', token.decrypted_secret
    ),
    timeout_milliseconds := 30000
  )
  FROM vault.decrypted_secrets project, vault.decrypted_secrets token
  WHERE project.name = 'project_url' AND token.name = 'cron_secret'
    AND EXISTS (
      SELECT 1 FROM public.announcement_deliveries
      WHERE status = 'accepted' AND receipt_status IS NULL AND provider_ticket_id IS NOT NULL
        AND updated_at BETWEEN now() - interval '24 hours' AND now() - interval '15 minutes'
    );
  $job$
);
