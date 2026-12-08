-- Store per-account notification consent and delivery preferences.
-- The empty object deliberately opts users out until they explicitly enable reminders.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS notification_preferences jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_notification_preferences_object_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_notification_preferences_object_check
      CHECK (jsonb_typeof(notification_preferences) = 'object');
  END IF;
END
$$;
