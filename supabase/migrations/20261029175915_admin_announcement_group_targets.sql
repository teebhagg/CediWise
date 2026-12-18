-- One-time, durable audience snapshots for admin push campaigns.
-- Existing campaigns and delivery outcomes remain readable.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.announcement_deliveries
    GROUP BY campaign_id, push_device_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate announcement_deliveries (campaign_id, push_device_id) rows exist; resolve them explicitly before applying this migration';
  END IF;
END;
$$;

ALTER TABLE public.announcement_campaigns
  ADD COLUMN IF NOT EXISTS idempotency_key uuid,
  ADD COLUMN IF NOT EXISTS request_hash text,
  ADD COLUMN IF NOT EXISTS preview_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS snapshot_version smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS candidate_user_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS recipient_user_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS eligible_device_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS excluded_user_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS excluded_device_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS skipped_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unknown_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.announcement_campaigns
  ADD COLUMN IF NOT EXISTS queued_at timestamptz;

COMMENT ON COLUMN public.announcement_campaigns.success_count IS
  'Expo provider accepted-ticket count; this does not confirm device display or receipt.';
COMMENT ON COLUMN public.announcement_campaigns.unknown_count IS
  'Device submissions whose provider acceptance or rejection could not be confirmed; never retried automatically.';

ALTER TABLE public.announcement_campaigns
  DROP CONSTRAINT IF EXISTS announcement_campaigns_audience_type_check;
ALTER TABLE public.announcement_campaigns
  ADD CONSTRAINT announcement_campaigns_audience_type_check
  CHECK (audience_type = ANY (ARRAY['all', 'single_user', 'selected_group']));

ALTER TABLE public.announcement_campaigns
  DROP CONSTRAINT IF EXISTS announcement_campaigns_status_check;
ALTER TABLE public.announcement_campaigns
  ADD CONSTRAINT announcement_campaigns_status_check
  CHECK (status = ANY (ARRAY['draft', 'queued', 'sending', 'sent', 'partial', 'failed', 'unknown']));

CREATE UNIQUE INDEX IF NOT EXISTS announcement_campaigns_idempotency_key_uidx
  ON public.announcement_campaigns (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Keep request keys after an admin deletes campaign history so an uncertain
-- browser retry cannot create a second provider send with the same key.
CREATE TABLE IF NOT EXISTS public.announcement_campaign_idempotency (
  idempotency_key uuid PRIMARY KEY,
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  campaign_id uuid UNIQUE REFERENCES public.announcement_campaigns (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.announcement_campaign_idempotency ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.announcement_campaign_idempotency FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.announcement_campaign_idempotency TO service_role;

INSERT INTO public.announcement_campaign_idempotency (
  idempotency_key, request_hash, campaign_id, created_at
)
SELECT idempotency_key, request_hash, id, created_at
FROM public.announcement_campaigns
WHERE idempotency_key IS NOT NULL AND request_hash IS NOT NULL
ON CONFLICT (idempotency_key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.keep_announcement_campaign_idempotency()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.idempotency_key IS NOT NULL THEN
    INSERT INTO public.announcement_campaign_idempotency (
      idempotency_key, request_hash, campaign_id, created_at
    ) VALUES (
      NEW.idempotency_key, NEW.request_hash, NEW.id, COALESCE(NEW.created_at, now())
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_announcement_campaign_idempotency() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.keep_announcement_campaign_idempotency() TO service_role;
DROP TRIGGER IF EXISTS announcement_campaign_keep_idempotency ON public.announcement_campaigns;
CREATE TRIGGER announcement_campaign_keep_idempotency
  AFTER INSERT ON public.announcement_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.keep_announcement_campaign_idempotency();

ALTER TABLE public.announcement_deliveries
  DROP CONSTRAINT IF EXISTS announcement_deliveries_status_check;
ALTER TABLE public.announcement_deliveries
  ADD CONSTRAINT announcement_deliveries_status_check
  CHECK (status = ANY (ARRAY['pending', 'sending', 'accepted', 'rejected', 'unknown', 'skipped', 'success', 'error']));

ALTER TABLE public.announcement_deliveries
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.announcement_deliveries
  DROP CONSTRAINT IF EXISTS announcement_deliveries_attempt_count_check;
ALTER TABLE public.announcement_deliveries
  ADD CONSTRAINT announcement_deliveries_attempt_count_check CHECK (attempt_count >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS announcement_deliveries_campaign_device_uidx
  ON public.announcement_deliveries (campaign_id, push_device_id);
CREATE INDEX IF NOT EXISTS announcement_deliveries_campaign_status_idx
  ON public.announcement_deliveries (campaign_id, status);

CREATE TABLE IF NOT EXISTS public.announcement_campaign_recipients (
  campaign_id uuid NOT NULL REFERENCES public.announcement_campaigns (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  display_label text NOT NULL DEFAULT '',
  contact_hint text NOT NULL DEFAULT '',
  is_eligible_for_inbox boolean NOT NULL DEFAULT true,
  eligible_device_count integer NOT NULL DEFAULT 0,
  excluded_device_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, user_id),
  CONSTRAINT announcement_campaign_recipients_device_counts_check
    CHECK (eligible_device_count >= 0 AND excluded_device_count >= 0)
);
ALTER TABLE public.announcement_campaign_recipients
  ADD COLUMN IF NOT EXISTS display_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_hint text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_eligible_for_inbox boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS eligible_device_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS excluded_device_count integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS announcement_campaign_recipients_user_campaign_idx
  ON public.announcement_campaign_recipients (user_id, campaign_id);

ALTER TABLE public.announcement_campaign_recipients ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS announcement_campaign_recipients_select_own
  ON public.announcement_campaign_recipients;
CREATE POLICY announcement_campaign_recipients_select_own
  ON public.announcement_campaign_recipients
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id AND is_eligible_for_inbox);
REVOKE ALL ON public.announcement_campaign_recipients FROM anon, authenticated;
GRANT SELECT ON public.announcement_campaign_recipients TO authenticated;
GRANT ALL ON public.announcement_campaign_recipients TO service_role;

DROP POLICY IF EXISTS announcement_campaigns_user_read_sent
  ON public.announcement_campaigns;
CREATE POLICY announcement_campaigns_user_read_sent
  ON public.announcement_campaigns
  FOR SELECT TO authenticated
  USING (
    status = ANY (ARRAY['sent', 'partial', 'failed', 'unknown'])
    AND sent_at IS NOT NULL
    AND (
      audience_type = 'all'
      OR (audience_type = 'single_user' AND target_user_id = (SELECT auth.uid()))
      OR (
        audience_type = 'selected_group'
        AND EXISTS (
          SELECT 1
          FROM public.announcement_campaign_recipients AS recipient
          WHERE recipient.campaign_id = announcement_campaigns.id
            AND recipient.user_id = (SELECT auth.uid())
            AND recipient.is_eligible_for_inbox
        )
      )
    )
  );

-- Device tokens stay server-only. Dashboard reports return sanitized columns.
DROP POLICY IF EXISTS announcement_deliveries_admin_read
  ON public.announcement_deliveries;
REVOKE ALL ON public.announcement_deliveries FROM anon, authenticated;
GRANT ALL ON public.announcement_deliveries TO service_role;

-- A user can only write a read receipt for a campaign they can read.
DROP POLICY IF EXISTS user_announcement_reads_insert_own
  ON public.user_announcement_reads;
CREATE POLICY user_announcement_reads_insert_own
  ON public.user_announcement_reads
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.announcement_campaigns AS campaign
      WHERE campaign.id = campaign_id
        AND campaign.status = ANY (ARRAY['sent', 'partial', 'failed', 'unknown'])
        AND campaign.sent_at IS NOT NULL
        AND (
          campaign.audience_type = 'all'
          OR (campaign.audience_type = 'single_user' AND campaign.target_user_id = (SELECT auth.uid()))
          OR (
            campaign.audience_type = 'selected_group'
            AND EXISTS (
              SELECT 1 FROM public.announcement_campaign_recipients AS recipient
              WHERE recipient.campaign_id = campaign.id
                AND recipient.user_id = (SELECT auth.uid())
                AND recipient.is_eligible_for_inbox
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS user_announcement_reads_update_own
  ON public.user_announcement_reads;
CREATE POLICY user_announcement_reads_update_own
  ON public.user_announcement_reads
  FOR UPDATE TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.announcement_campaigns AS campaign
      WHERE campaign.id = campaign_id
        AND campaign.status = ANY (ARRAY['sent', 'partial', 'failed', 'unknown'])
        AND campaign.sent_at IS NOT NULL
        AND (
          campaign.audience_type = 'all'
          OR (campaign.audience_type = 'single_user' AND campaign.target_user_id = (SELECT auth.uid()))
          OR (
            campaign.audience_type = 'selected_group'
            AND EXISTS (
              SELECT 1 FROM public.announcement_campaign_recipients AS recipient
              WHERE recipient.campaign_id = campaign.id
                AND recipient.user_id = (SELECT auth.uid())
                AND recipient.is_eligible_for_inbox
            )
          )
        )
    )
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.announcement_campaigns AS campaign
      WHERE campaign.id = campaign_id
        AND campaign.status = ANY (ARRAY['sent', 'partial', 'failed', 'unknown'])
        AND campaign.sent_at IS NOT NULL
        AND (
          campaign.audience_type = 'all'
          OR (campaign.audience_type = 'single_user' AND campaign.target_user_id = (SELECT auth.uid()))
          OR (
            campaign.audience_type = 'selected_group'
            AND EXISTS (
              SELECT 1 FROM public.announcement_campaign_recipients AS recipient
              WHERE recipient.campaign_id = campaign.id
                AND recipient.user_id = (SELECT auth.uid())
                AND recipient.is_eligible_for_inbox
            )
          )
        )
    )
  );

CREATE OR REPLACE FUNCTION public.create_announcement_campaign_snapshot(
  p_title text,
  p_body text,
  p_deep_link text,
  p_audience_type text,
  p_target_user_id uuid,
  p_candidate_user_count integer,
  p_candidate_user_ids uuid[],
  p_push_device_ids uuid[],
  p_candidate_details jsonb,
  p_created_by uuid,
  p_idempotency_key uuid,
  p_request_hash text
)
RETURNS TABLE (
  campaign_id uuid,
  candidate_user_count integer,
  recipient_user_count integer,
  eligible_device_count integer,
  excluded_user_count integer,
  excluded_device_count integer,
  preview_expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_campaign_id uuid;
  v_user_ids uuid[];
  v_device_ids uuid[];
  v_candidate_user_count integer := 0;
  v_recipient_user_count integer := 0;
  v_eligible_device_count integer := 0;
  v_candidate_device_count integer := 0;
  v_excluded_user_count integer := 0;
  v_excluded_device_count integer := 0;
  v_existing record;
  v_existing_key record;
  v_detail_user_ids uuid[];
  v_expires_at timestamptz := now() + interval '15 minutes';
BEGIN
  IF p_audience_type NOT IN ('all', 'single_user', 'selected_group') THEN
    RAISE EXCEPTION 'Unsupported announcement audience';
  END IF;
  IF p_created_by IS NULL OR p_idempotency_key IS NULL
     OR p_request_hash IS NULL OR p_request_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid campaign identity';
  END IF;
  IF p_title IS NULL OR length(btrim(p_title)) = 0 OR length(btrim(p_title)) > 120
     OR p_body IS NULL OR length(btrim(p_body)) = 0 OR length(btrim(p_body)) > 500 THEN
    RAISE EXCEPTION 'Invalid announcement content';
  END IF;
  IF p_deep_link IS NOT NULL AND (
       left(p_deep_link, 1) <> '/'
       OR left(p_deep_link, 2) = '//'
       OR strpos(p_deep_link, chr(92)) > 0
       OR p_deep_link ~ '[[:cntrl:]]'
       OR length(p_deep_link) > 500
     ) THEN
    RAISE EXCEPTION 'Deep link must be a local app path';
  END IF;

  -- Remove abandoned, unconfirmed previews. They have never dispatched a push.
  DELETE FROM public.announcement_campaigns AS old_preview
    WHERE old_preview.status = 'draft'
      AND old_preview.preview_expires_at <= now();

  SELECT request.request_hash, request.campaign_id
    INTO v_existing_key
    FROM public.announcement_campaign_idempotency AS request
    WHERE request.idempotency_key = p_idempotency_key
    FOR UPDATE;
  IF FOUND THEN
    IF v_existing_key.request_hash IS DISTINCT FROM p_request_hash THEN
      RAISE EXCEPTION 'Idempotency key was already used for different campaign content';
    END IF;
    IF v_existing_key.campaign_id IS NULL THEN
      RAISE EXCEPTION 'Idempotency key belongs to a deleted campaign; create a fresh preview';
    END IF;
    SELECT campaign.id, campaign.request_hash, campaign.candidate_user_count,
           campaign.recipient_user_count, campaign.eligible_device_count,
           campaign.excluded_user_count, campaign.excluded_device_count,
           campaign.preview_expires_at
      INTO v_existing
      FROM public.announcement_campaigns AS campaign
      WHERE campaign.id = v_existing_key.campaign_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Idempotency key belongs to a deleted campaign; create a fresh preview';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_existing.candidate_user_count,
                        v_existing.recipient_user_count, v_existing.eligible_device_count,
                        v_existing.excluded_user_count, v_existing.excluded_device_count,
                        v_existing.preview_expires_at;
    RETURN;
  END IF;

  IF p_audience_type = 'all' THEN
    IF p_target_user_id IS NOT NULL OR p_candidate_user_ids IS NOT NULL OR p_push_device_ids IS NOT NULL
       OR p_candidate_user_count IS NULL OR p_candidate_user_count < 0 THEN
      RAISE EXCEPTION 'All-user campaigns cannot include a client-selected recipient snapshot';
    END IF;
    v_candidate_user_count := p_candidate_user_count;
    SELECT count(*)::integer INTO v_candidate_device_count FROM public.push_devices;
  ELSIF p_audience_type = 'single_user' THEN
    IF p_target_user_id IS NULL OR p_candidate_user_ids IS NOT NULL OR p_push_device_ids IS NOT NULL THEN
      RAISE EXCEPTION 'A single-user campaign requires one target user';
    END IF;
    IF p_candidate_user_count IS DISTINCT FROM 1 THEN
      RAISE EXCEPTION 'Single-user campaign candidate count must be one';
    END IF;
    v_candidate_user_count := 1;
    v_user_ids := ARRAY[p_target_user_id];
    SELECT count(*)::integer INTO v_candidate_device_count
      FROM public.push_devices WHERE user_id = p_target_user_id;
  ELSE
    IF p_target_user_id IS NOT NULL OR p_candidate_user_ids IS NULL OR p_push_device_ids IS NULL THEN
      RAISE EXCEPTION 'Selected-group campaign requires a user and device snapshot';
    END IF;
    IF cardinality(p_candidate_user_ids) > 1000 THEN
      RAISE EXCEPTION 'Audience exceeds the 1,000 user limit';
    END IF;
    SELECT COALESCE(array_agg(DISTINCT candidate.user_id ORDER BY candidate.user_id), ARRAY[]::uuid[])
      INTO v_user_ids
      FROM unnest(p_candidate_user_ids) AS candidate(user_id);
    IF cardinality(v_user_ids) = 0 THEN
      RAISE EXCEPTION 'Select at least one user';
    END IF;
    IF cardinality(v_user_ids) > 1000 THEN
      RAISE EXCEPTION 'Audience exceeds the 1,000 user limit';
    END IF;
    IF p_candidate_user_count IS DISTINCT FROM cardinality(v_user_ids) THEN
      RAISE EXCEPTION 'Candidate count does not match the user snapshot';
    END IF;
    IF jsonb_typeof(p_candidate_details) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Selected-group candidate details are required';
    END IF;
    IF jsonb_array_length(p_candidate_details) <> cardinality(v_user_ids) THEN
      RAISE EXCEPTION 'Candidate details do not match the user snapshot';
    END IF;
    SELECT COALESCE(
      array_agg(DISTINCT (detail.value->>'userId')::uuid ORDER BY (detail.value->>'userId')::uuid),
      ARRAY[]::uuid[]
    )
      INTO v_detail_user_ids
      FROM jsonb_array_elements(p_candidate_details) AS detail(value);
    IF v_detail_user_ids IS DISTINCT FROM v_user_ids THEN
      RAISE EXCEPTION 'Candidate details do not match the user snapshot';
    END IF;
    v_candidate_user_count := p_candidate_user_count;
    SELECT COALESCE(array_agg(DISTINCT candidate.device_id ORDER BY candidate.device_id), ARRAY[]::uuid[])
      INTO v_device_ids
      FROM unnest(p_push_device_ids) AS candidate(device_id);
    SELECT count(*)::integer INTO v_candidate_device_count
      FROM public.push_devices AS device WHERE device.user_id = ANY(v_user_ids);
  END IF;

  INSERT INTO public.announcement_campaigns (
    title, body, deep_link, audience_type, target_user_id, status, created_by,
    idempotency_key, request_hash, preview_expires_at, snapshot_version,
    candidate_user_count
  ) VALUES (
    btrim(p_title), btrim(p_body), NULLIF(btrim(p_deep_link), ''),
    p_audience_type, p_target_user_id, 'draft', p_created_by,
    p_idempotency_key, p_request_hash, v_expires_at, 1,
    v_candidate_user_count
  )
  ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
  RETURNING id INTO v_campaign_id;

  IF v_campaign_id IS NULL THEN
    SELECT request.request_hash, request.campaign_id
      INTO v_existing_key
      FROM public.announcement_campaign_idempotency AS request
      WHERE request.idempotency_key = p_idempotency_key
      FOR UPDATE;
    IF NOT FOUND OR v_existing_key.request_hash IS DISTINCT FROM p_request_hash THEN
      RAISE EXCEPTION 'Preview request could not be recovered';
    END IF;
    IF v_existing_key.campaign_id IS NULL THEN
      RAISE EXCEPTION 'Idempotency key belongs to a deleted campaign; create a fresh preview';
    END IF;
    SELECT campaign.id, campaign.request_hash, campaign.candidate_user_count,
           campaign.recipient_user_count, campaign.eligible_device_count,
           campaign.excluded_user_count, campaign.excluded_device_count,
           campaign.preview_expires_at
      INTO v_existing
      FROM public.announcement_campaigns AS campaign
      WHERE campaign.id = v_existing_key.campaign_id;
    IF NOT FOUND OR v_existing.request_hash IS DISTINCT FROM p_request_hash THEN
      RAISE EXCEPTION 'Preview request could not be recovered';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_existing.candidate_user_count,
                        v_existing.recipient_user_count, v_existing.eligible_device_count,
                        v_existing.excluded_user_count, v_existing.excluded_device_count,
                        v_existing.preview_expires_at;
    RETURN;
  END IF;

  IF p_audience_type = 'all' THEN
    INSERT INTO public.announcement_deliveries (campaign_id, push_device_id, expo_push_token, status)
    SELECT v_campaign_id, device.id, device.expo_push_token, 'pending'
      FROM public.push_devices AS device
      WHERE device.is_active = true
    ON CONFLICT (campaign_id, push_device_id) DO NOTHING;
  ELSIF p_audience_type = 'single_user' THEN
    INSERT INTO public.announcement_deliveries (campaign_id, push_device_id, expo_push_token, status)
    SELECT v_campaign_id, device.id, device.expo_push_token, 'pending'
      FROM public.push_devices AS device
      WHERE device.is_active = true AND device.user_id = p_target_user_id
    ON CONFLICT (campaign_id, push_device_id) DO NOTHING;
  ELSE
    INSERT INTO public.announcement_deliveries (campaign_id, push_device_id, expo_push_token, status)
    SELECT v_campaign_id, device.id, device.expo_push_token, 'pending'
      FROM public.push_devices AS device
      WHERE device.id = ANY(v_device_ids)
        AND device.user_id = ANY(v_user_ids)
        AND device.is_active = true
    ON CONFLICT (campaign_id, push_device_id) DO NOTHING;

    IF (SELECT count(*) FROM public.announcement_deliveries AS delivery
        WHERE delivery.campaign_id = v_campaign_id) <> cardinality(v_device_ids) THEN
      RAISE EXCEPTION 'A selected device changed during preview; prepare a fresh preview';
    END IF;

    INSERT INTO public.announcement_campaign_recipients (
      campaign_id, user_id, display_label, contact_hint, is_eligible_for_inbox,
      eligible_device_count, excluded_device_count
    )
    SELECT
      v_campaign_id,
      candidate.user_id,
      COALESCE(NULLIF(detail.value->>'displayLabel', ''), 'User ' || left(candidate.user_id::text, 8)),
      COALESCE(NULLIF(detail.value->>'contactHint', ''), 'No contact details'),
      COALESCE(eligible.device_count, 0) > 0,
      COALESCE(eligible.device_count, 0)::integer,
      GREATEST(COALESCE(total.device_count, 0) - COALESCE(eligible.device_count, 0), 0)::integer
    FROM unnest(v_user_ids) AS candidate(user_id)
    JOIN jsonb_array_elements(p_candidate_details) AS detail(value)
      ON detail.value->>'userId' = candidate.user_id::text
    LEFT JOIN LATERAL (
      SELECT count(*) AS device_count
      FROM public.push_devices AS device
      JOIN public.announcement_deliveries AS delivery
        ON delivery.push_device_id = device.id
       AND delivery.campaign_id = v_campaign_id
       AND delivery.status = 'pending'
      WHERE device.user_id = candidate.user_id
    ) AS eligible ON true
    LEFT JOIN LATERAL (
      SELECT count(*) AS device_count
      FROM public.push_devices AS device
      WHERE device.user_id = candidate.user_id
    ) AS total ON true
    ON CONFLICT (campaign_id, user_id) DO NOTHING;
  END IF;

  SELECT count(DISTINCT device.user_id)::integer, count(*)::integer
    INTO v_recipient_user_count, v_eligible_device_count
    FROM public.announcement_deliveries AS delivery
    JOIN public.push_devices AS device ON device.id = delivery.push_device_id
    WHERE delivery.campaign_id = v_campaign_id AND delivery.status = 'pending';

  v_excluded_user_count := GREATEST(v_candidate_user_count - v_recipient_user_count, 0);
  v_excluded_device_count := GREATEST(v_candidate_device_count - v_eligible_device_count, 0);

  UPDATE public.announcement_campaigns AS campaign
    SET recipient_user_count = v_recipient_user_count,
        eligible_device_count = v_eligible_device_count,
        excluded_user_count = v_excluded_user_count,
        excluded_device_count = v_excluded_device_count
    WHERE campaign.id = v_campaign_id;

  RETURN QUERY SELECT v_campaign_id, v_candidate_user_count, v_recipient_user_count,
                      v_eligible_device_count, v_excluded_user_count,
                      v_excluded_device_count, v_expires_at;
END;
$$;

REVOKE ALL ON FUNCTION public.create_announcement_campaign_snapshot(
  text, text, text, text, uuid, integer, uuid[], uuid[], jsonb, uuid, uuid, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_announcement_campaign_snapshot(
  text, text, text, text, uuid, integer, uuid[], uuid[], jsonb, uuid, uuid, text
) TO service_role;
