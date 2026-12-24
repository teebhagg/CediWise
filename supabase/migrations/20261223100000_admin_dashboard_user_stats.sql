-- Aggregate the dashboard home user numbers in one query instead of paging
-- through every Auth user on each page load. Service-role only.
CREATE OR REPLACE FUNCTION private.admin_dashboard_user_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH users AS MATERIALIZED (
      SELECT u.created_at, p.id IS NOT NULL AS has_profile, coalesce(p.setup_completed, false) AS setup_completed
      FROM auth.users AS u
      LEFT JOIN public.profiles AS p ON p.id = u.id
    )
    SELECT jsonb_build_object(
      'totalUsers', count(*),
      'usersWithProfiles', count(*) FILTER (WHERE has_profile),
      'setupCompletedCount', count(*) FILTER (WHERE setup_completed),
      'newUsersThisWeek', count(*) FILTER (WHERE created_at >= now() - interval '7 days'),
      'newUsersPreviousWeek', count(*) FILTER (WHERE created_at >= now() - interval '14 days' AND created_at < now() - interval '7 days'),
      'newUsersThisMonth', count(*) FILTER (WHERE created_at >= now() - interval '30 days'),
      'newUsersPreviousMonth', count(*) FILTER (WHERE created_at >= now() - interval '60 days' AND created_at < now() - interval '30 days'),
      'signupsByDay', (
        SELECT coalesce(jsonb_object_agg(day, total), '{}'::jsonb)
        FROM (
          SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, count(*) AS total
          FROM users
          WHERE created_at >= now() - interval '366 days'
          GROUP BY 1
        ) AS days
      )
    )
    FROM users
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.admin_dashboard_recent_users(p_limit integer DEFAULT 10)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id,
      'email', r.email,
      'phone', r.phone,
      'name', coalesce(r.raw_user_meta_data->>'full_name', r.raw_user_meta_data->>'name'),
      'hasProfile', p.id IS NOT NULL,
      'setupCompleted', coalesce(p.setup_completed, false),
      'createdAt', r.created_at
    ) ORDER BY r.created_at DESC, r.id DESC), '[]'::jsonb)
    FROM (
      SELECT u.id, u.email, u.phone, u.raw_user_meta_data, u.created_at
      FROM auth.users AS u
      ORDER BY u.created_at DESC NULLS LAST, u.id DESC
      LIMIT least(greatest(coalesce(p_limit, 10), 1), 100)
    ) AS r
    LEFT JOIN public.profiles AS p ON p.id = r.id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_dashboard_user_stats()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.admin_dashboard_user_stats() $$;

CREATE OR REPLACE FUNCTION public.admin_dashboard_recent_users(p_limit integer DEFAULT 10)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.admin_dashboard_recent_users(p_limit) $$;

REVOKE ALL ON FUNCTION private.admin_dashboard_user_stats() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.admin_dashboard_recent_users(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_dashboard_user_stats() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_dashboard_recent_users(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.admin_dashboard_user_stats() TO service_role;
GRANT EXECUTE ON FUNCTION private.admin_dashboard_recent_users(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_user_stats() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_dashboard_recent_users(integer) TO service_role;
