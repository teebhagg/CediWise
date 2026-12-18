INSERT INTO public.mobile_feature_flags (flag_key, enabled, rollout_percentage, platform)
VALUES ('sme_mts_estimate_v1', false, 0, 'all')
ON CONFLICT (flag_key) DO NOTHING;
