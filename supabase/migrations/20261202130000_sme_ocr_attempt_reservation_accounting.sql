BEGIN;

-- A reserved provider attempt has already been charged to the shared provider
-- cap. Count it for the entire applicable user quota period even if the Edge
-- Function terminates before it can settle the diagnostic status.
CREATE OR REPLACE FUNCTION public.sme_reserve_receipt_ocr_quota(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tier text := 'trial';
  v_month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_day_start timestamptz := date_trunc('day', now() AT TIME ZONE 'Africa/Accra') AT TIME ZONE 'Africa/Accra';
  v_month_used integer := 0;
  v_day_used integer := 0;
  v_lifetime_used integer := 0;
  v_reservation_id uuid;
BEGIN
  IF auth.role() <> 'service_role' OR p_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'unauthorized';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('sme-receipt-ocr-quota:' || p_user_id::text, 0));

  IF EXISTS (
    SELECT 1 FROM public.subscriptions subscription
    WHERE subscription.user_id = p_user_id
      AND subscription.plan = 'sme'
      AND (subscription.status = 'active'
        OR (subscription.status = 'grace_period' AND subscription.grace_period_end > now()))
  ) THEN
    v_tier := 'paid';
  ELSIF EXISTS (
    SELECT 1 FROM public.subscriptions subscription
    WHERE subscription.user_id = p_user_id
      AND subscription.plan = 'sme'
      AND subscription.status = 'trial'
      AND subscription.trial_ends_at > now()
  ) THEN
    v_tier := 'trial';
  ELSE
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'receipt_ocr_not_available';
  END IF;

  SELECT
    count(*) FILTER (WHERE created_at >= v_month_start)::integer,
    count(*) FILTER (WHERE created_at >= v_day_start AND created_at < v_day_start + interval '1 day')::integer,
    count(*)::integer
  INTO v_month_used, v_day_used, v_lifetime_used
  FROM public.sme_receipt_ocr_usage
  WHERE user_id = p_user_id
    AND ((v_tier = 'paid' AND quota_tier = 'paid') OR v_tier = 'trial');

  IF v_tier = 'paid' AND v_month_used >= 30 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'receipt_ocr_monthly_limit_exceeded';
  END IF;
  IF v_tier = 'paid' AND v_day_used >= 5 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'receipt_ocr_daily_limit_exceeded';
  END IF;
  IF v_tier = 'trial' AND v_lifetime_used >= 10 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'receipt_ocr_lifetime_limit_exceeded';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('sme-receipt-ocr-provider-daily:' || v_day_start::text, 0));
  DELETE FROM public.sme_receipt_ocr_provider_daily_usage
  WHERE usage_date < (now() AT TIME ZONE 'UTC')::date - 30;
  INSERT INTO public.sme_receipt_ocr_provider_daily_usage (usage_date, attempt_count)
  VALUES ((now() AT TIME ZONE 'UTC')::date, 1)
  ON CONFLICT (usage_date) DO UPDATE
    SET attempt_count = public.sme_receipt_ocr_provider_daily_usage.attempt_count + 1
    WHERE public.sme_receipt_ocr_provider_daily_usage.attempt_count < 450;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'receipt_ocr_provider_daily_limit_exceeded';
  END IF;

  INSERT INTO public.sme_receipt_ocr_usage (user_id, quota_tier)
  VALUES (p_user_id, v_tier)
  RETURNING id INTO v_reservation_id;

  RETURN jsonb_build_object(
    'reservation_id', v_reservation_id,
    'quota_tier', v_tier,
    'monthly_limit', CASE WHEN v_tier = 'paid' THEN 30 ELSE NULL END,
    'daily_limit', CASE WHEN v_tier = 'paid' THEN 5 ELSE NULL END,
    'lifetime_limit', CASE WHEN v_tier = 'trial' THEN 10 ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sme_reserve_receipt_ocr_quota(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sme_reserve_receipt_ocr_quota(uuid) TO service_role;

COMMENT ON FUNCTION public.sme_reserve_receipt_ocr_quota(uuid) IS
  'Reserves one OCR attempt and counts every reserved, successful, or failed attempt against user and shared daily limits.';

COMMIT;
