-- Admin-only user directory query. Auth's Admin API has page-number pagination
-- only; this function joins Auth and public profile data before keyset paging.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;
-- No index on auth.users: Supabase Auth owns that table, so migrations cannot add one.

CREATE OR REPLACE FUNCTION private.admin_compare_versions(p_left text, p_right text)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_left text[] := string_to_array(coalesce(p_left, ''), '.');
  v_right text[] := string_to_array(coalesce(p_right, ''), '.');
  v_left_part numeric;
  v_right_part numeric;
  v_part text;
BEGIN
  FOR i IN 1..greatest(cardinality(v_left), cardinality(v_right)) LOOP
    v_part := substring(coalesce(v_left[i], '') from '^(-?[0-9]+)');
    v_left_part := coalesce(v_part::numeric, 0);
    v_part := substring(coalesce(v_right[i], '') from '^(-?[0-9]+)');
    v_right_part := coalesce(v_part::numeric, 0);
    IF v_left_part > v_right_part THEN RETURN 1; END IF;
    IF v_left_part < v_right_part THEN RETURN -1; END IF;
  END LOOP;
  RETURN 0;
END;
$$;

CREATE OR REPLACE FUNCTION private.admin_list_users_page(
  p_limit integer,
  p_cursor_created_at timestamptz DEFAULT NULL,
  p_cursor_id uuid DEFAULT NULL,
  p_direction text DEFAULT 'next',
  p_filters jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_search text := nullif(btrim(p_filters->>'search'), '');
  v_profile_status text := nullif(p_filters->>'profileStatus', 'all');
  v_tier text := nullif(p_filters->>'tier', 'all');
  v_subscription_status text := nullif(p_filters->>'subscriptionStatus', 'all');
  v_inactive_days integer;
  v_version_status text := nullif(p_filters->>'versionStatus', 'all');
  v_total bigint;
  v_fetched integer;
  v_rows jsonb;
  v_first_created_at timestamptz;
  v_first_id uuid;
  v_last_created_at timestamptz;
  v_last_id uuid;
  v_has_previous boolean;
  v_has_next boolean;
  v_previous_cursor jsonb;
  v_next_cursor jsonb;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
    RAISE EXCEPTION 'limit must be between 1 and 100' USING ERRCODE = '22023';
  END IF;
  IF p_direction NOT IN ('next', 'previous') THEN
    RAISE EXCEPTION 'invalid cursor direction' USING ERRCODE = '22023';
  END IF;
  IF p_cursor_id IS NULL AND p_direction = 'previous' THEN
    RAISE EXCEPTION 'previous direction requires a cursor' USING ERRCODE = '22023';
  END IF;
  IF (p_cursor_created_at IS NULL) <> (p_cursor_id IS NULL) THEN
    RAISE EXCEPTION 'cursor timestamp and id must be supplied together' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(coalesce(p_filters, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'filters must be an object' USING ERRCODE = '22023';
  END IF;
  IF v_profile_status IS NOT NULL AND v_profile_status NOT IN ('complete', 'incomplete', 'missing') THEN
    RAISE EXCEPTION 'invalid profile status filter' USING ERRCODE = '22023';
  END IF;
  IF v_tier IS NOT NULL AND v_tier NOT IN ('free', 'budget', 'sme') THEN
    RAISE EXCEPTION 'invalid tier filter' USING ERRCODE = '22023';
  END IF;
  IF v_subscription_status IS NOT NULL AND v_subscription_status NOT IN ('active', 'trial', 'expired', 'canceled') THEN
    RAISE EXCEPTION 'invalid subscription status filter' USING ERRCODE = '22023';
  END IF;
  IF v_version_status IS NOT NULL AND v_version_status NOT IN ('outdated', 'current', 'unknown') THEN
    RAISE EXCEPTION 'invalid version status filter' USING ERRCODE = '22023';
  END IF;
  IF nullif(p_filters->>'inactiveDays', '') IS NOT NULL THEN
    IF p_filters->>'inactiveDays' !~ '^(15|30|45|60|75|90)$' THEN
      RAISE EXCEPTION 'invalid inactivity filter' USING ERRCODE = '22023';
    END IF;
    v_inactive_days := (p_filters->>'inactiveDays')::integer;
  END IF;
  IF v_search IS NOT NULL AND char_length(v_search) < 3 THEN
    RAISE EXCEPTION 'search must contain at least 3 characters' USING ERRCODE = '22023';
  END IF;

  WITH directory AS MATERIALIZED (
    SELECT
      u.id,
      u.email,
      u.phone,
      coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name') AS name,
      u.created_at,
      u.last_sign_in_at,
      d.last_seen_at,
      d.platform AS device_platform,
      d.app_version AS device_app_version,
      p.id IS NOT NULL AS has_profile,
      coalesce(p.setup_completed, false) AS setup_completed,
      p.payday_day,
      p.stable_salary,
      p.rent,
      p.side_income,
      p.tithe_remittance,
      p.life_stage,
      p.dependents_count,
      p.income_frequency,
      p.spending_style,
      p.financial_priority,
      s.plan AS subscription_tier,
      CASE WHEN s.user_id IS NULL THEN NULL WHEN s.status = 'cancelled' THEN 'canceled' ELSE s.status END AS subscription_status,
      s.trial_ends_at,
      s.pending_tier,
      av.version AS active_app_version
    FROM auth.users AS u
    LEFT JOIN public.profiles AS p ON p.id = u.id
    LEFT JOIN public.subscriptions AS s ON s.user_id = u.id
    LEFT JOIN LATERAL (
      SELECT pd.last_seen_at, pd.platform, pd.app_version
      FROM public.push_devices AS pd
      WHERE pd.user_id = u.id AND pd.is_active = true
      ORDER BY pd.last_seen_at DESC, pd.id DESC
      LIMIT 1
    ) AS d ON true
    LEFT JOIN LATERAL (
      SELECT versions.version
      FROM public.app_versions AS versions
      WHERE versions.is_active = true AND versions.platform = d.platform
      ORDER BY versions.updated_at DESC, versions.id DESC
      LIMIT 1
    ) AS av ON true
  ),
  filtered AS MATERIALIZED (
    SELECT directory.*,
      CASE
        WHEN device_app_version IS NULL OR device_platform IS NULL OR active_app_version IS NULL THEN 'unknown'
        WHEN private.admin_compare_versions(device_app_version, active_app_version) < 0 THEN 'outdated'
        ELSE 'current'
      END AS version_status,
      coalesce(last_seen_at, last_sign_in_at) AS last_active_at
    FROM directory
    WHERE
      (v_search IS NULL OR (
        strpos(lower(coalesce(email, '')), lower(v_search)) > 0 OR
        strpos(lower(coalesce(phone, '')), lower(v_search)) > 0 OR
        strpos(lower(coalesce(name, '')), lower(v_search)) > 0 OR
        strpos(lower(id::text), lower(v_search)) > 0
      ))
      AND (v_profile_status IS NULL OR
        (v_profile_status = 'missing' AND NOT has_profile) OR
        (v_profile_status = 'complete' AND has_profile AND setup_completed) OR
        (v_profile_status = 'incomplete' AND has_profile AND NOT setup_completed))
      AND (v_tier IS NULL OR coalesce(subscription_tier, 'free') = v_tier)
      AND (v_subscription_status IS NULL OR subscription_status = v_subscription_status)
      AND (v_inactive_days IS NULL OR
        coalesce(last_seen_at, last_sign_in_at) IS NULL OR
        coalesce(last_seen_at, last_sign_in_at) <= statement_timestamp() - make_interval(days => v_inactive_days))
      AND (v_version_status IS NULL OR
        CASE
          WHEN device_app_version IS NULL OR device_platform IS NULL OR active_app_version IS NULL THEN 'unknown'
          WHEN private.admin_compare_versions(device_app_version, active_app_version) < 0 THEN 'outdated'
          ELSE 'current'
        END = v_version_status)
  ),
  limited AS MATERIALIZED (
    SELECT * FROM filtered
    WHERE p_cursor_id IS NULL OR
      (p_direction = 'next' AND (created_at, id) < (p_cursor_created_at, p_cursor_id)) OR
      (p_direction = 'previous' AND (created_at, id) > (p_cursor_created_at, p_cursor_id))
    ORDER BY
      CASE WHEN p_direction = 'previous' THEN created_at END ASC,
      CASE WHEN p_direction = 'previous' THEN id END ASC,
      CASE WHEN p_direction = 'next' THEN created_at END DESC,
      CASE WHEN p_direction = 'next' THEN id END DESC
    LIMIT p_limit + 1
  ),
  picked AS MATERIALIZED (
    SELECT * FROM limited
    ORDER BY
      CASE WHEN p_direction = 'previous' THEN created_at END ASC,
      CASE WHEN p_direction = 'previous' THEN id END ASC,
      CASE WHEN p_direction = 'next' THEN created_at END DESC,
      CASE WHEN p_direction = 'next' THEN id END DESC
    LIMIT p_limit
  ),
  summary AS (
    SELECT
      (SELECT count(*) FROM filtered) AS total,
      (SELECT count(*) FROM limited)::integer AS fetched,
      (SELECT jsonb_agg(jsonb_build_object(
        'id', id,
        'email', email,
        'phone', phone,
        'name', name,
        'createdAt', created_at,
        'lastSignInAt', last_sign_in_at,
        'lastActiveAt', last_active_at,
        'deviceAppVersion', device_app_version,
        'devicePlatform', device_platform,
        'versionStatus', version_status,
        'profile', CASE WHEN has_profile THEN jsonb_build_object(
          'setupCompleted', setup_completed,
          'paydayDay', payday_day,
          'stableSalary', stable_salary,
          'rent', rent,
          'sideIncome', side_income,
          'titheRemittance', tithe_remittance,
          'lifeStage', life_stage,
          'dependentsCount', dependents_count,
          'incomeFrequency', income_frequency,
          'spendingStyle', spending_style,
          'financialPriority', financial_priority
        ) ELSE NULL END,
        'subscription', CASE WHEN subscription_tier IS NOT NULL THEN jsonb_build_object(
          'tier', subscription_tier,
          'status', subscription_status,
          'trialEndsAt', trial_ends_at,
          'pendingTier', pending_tier,
          'monthlyPrice', 0
        ) ELSE NULL END
      ) ORDER BY
        CASE WHEN p_direction = 'previous' THEN created_at END DESC,
        CASE WHEN p_direction = 'previous' THEN id END DESC,
        CASE WHEN p_direction = 'next' THEN created_at END DESC,
        CASE WHEN p_direction = 'next' THEN id END DESC
      ) FROM picked) AS users,
      (SELECT created_at FROM picked ORDER BY created_at ASC, id ASC LIMIT 1) AS last_created_at,
      (SELECT id FROM picked ORDER BY created_at ASC, id ASC LIMIT 1) AS last_id,
      (SELECT created_at FROM picked ORDER BY created_at DESC, id DESC LIMIT 1) AS first_created_at,
      (SELECT id FROM picked ORDER BY created_at DESC, id DESC LIMIT 1) AS first_id
  )
  SELECT total, fetched, coalesce(users, '[]'::jsonb), first_created_at, first_id, last_created_at, last_id
  INTO v_total, v_fetched, v_rows, v_first_created_at, v_first_id, v_last_created_at, v_last_id
  FROM summary;

  v_has_previous := v_first_id IS NOT NULL AND p_cursor_id IS NOT NULL AND
    (p_direction <> 'previous' OR v_fetched > p_limit);
  v_has_next := v_last_id IS NOT NULL AND
    ((p_cursor_id IS NOT NULL AND p_direction = 'previous') OR v_fetched > p_limit);
  IF v_first_id IS NOT NULL AND v_has_previous THEN
    v_previous_cursor := jsonb_build_object('createdAt', v_first_created_at, 'id', v_first_id);
  END IF;
  IF v_last_id IS NOT NULL AND v_has_next THEN
    v_next_cursor := jsonb_build_object('createdAt', v_last_created_at, 'id', v_last_id);
  END IF;

  RETURN jsonb_build_object(
    'users', v_rows,
    'total', v_total,
    'hasPrevious', coalesce(v_has_previous, false),
    'hasNext', coalesce(v_has_next, false),
    'previousCursor', v_previous_cursor,
    'nextCursor', v_next_cursor
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_users_page(
  p_limit integer,
  p_cursor_created_at timestamptz DEFAULT NULL,
  p_cursor_id uuid DEFAULT NULL,
  p_direction text DEFAULT 'next',
  p_filters jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.admin_list_users_page(p_limit, p_cursor_created_at, p_cursor_id, p_direction, p_filters);
$$;

REVOKE ALL ON FUNCTION private.admin_compare_versions(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.admin_list_users_page(integer, timestamptz, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_list_users_page(integer, timestamptz, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.admin_list_users_page(integer, timestamptz, uuid, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_users_page(integer, timestamptz, uuid, text, jsonb) TO service_role;
