-- Push to devices on an older app version than the latest release for their platform.
-- Push only: no announcement_campaign_recipients rows are written, so row-level security
-- keeps these reminders out of the in-app inbox, where they would linger after upgrading.

ALTER TABLE public.announcement_campaigns
  DROP CONSTRAINT IF EXISTS announcement_campaigns_audience_type_check;
ALTER TABLE public.announcement_campaigns
  ADD CONSTRAINT announcement_campaigns_audience_type_check
  CHECK (audience_type = ANY (ARRAY['all', 'single_user', 'selected_group', 'outdated_devices']));

-- '0.4' -> {0,4,0,0}, compared part by part like isVersionAtLeast in the push sender. NULL when the text is not a version, so unknown versions never match.
CREATE OR REPLACE FUNCTION public.app_version_parts(p_version text)
RETURNS integer[]
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN p_version ~ '^\d{1,6}(\.\d{1,6}){0,3}$'
    THEN (string_to_array(p_version || '.0.0.0', '.')::integer[])[1:4] END
$$;

-- Same as 20261231140000 with the outdated_devices audience added. Existing grants stay.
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
#variable_conflict use_column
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
  IF p_audience_type NOT IN ('all', 'single_user', 'selected_group', 'outdated_devices') THEN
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
  ELSIF p_audience_type = 'outdated_devices' THEN
    IF p_target_user_id IS NOT NULL OR p_candidate_user_ids IS NOT NULL OR p_push_device_ids IS NOT NULL THEN
      RAISE EXCEPTION 'Outdated-device campaigns cannot include a client-selected recipient snapshot';
    END IF;
    SELECT COALESCE(array_agg(device.id), ARRAY[]::uuid[]), count(DISTINCT device.user_id)::integer, count(*)::integer
      INTO v_device_ids, v_candidate_user_count, v_candidate_device_count
      FROM public.push_devices AS device
      WHERE device.is_active = true
        AND EXISTS (
          SELECT 1 FROM public.app_versions AS latest
          WHERE latest.is_active = true
            AND latest.platform = device.platform
            AND public.app_version_parts(device.app_version) < public.app_version_parts(latest.version)
        );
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
  ELSIF p_audience_type = 'outdated_devices' THEN
    INSERT INTO public.announcement_deliveries (campaign_id, push_device_id, expo_push_token, status)
    SELECT v_campaign_id, device.id, device.expo_push_token, 'pending'
      FROM public.push_devices AS device
      WHERE device.id = ANY(v_device_ids) AND device.is_active = true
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
