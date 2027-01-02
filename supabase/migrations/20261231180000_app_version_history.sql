-- Keeps each app version change. A phone overwrites push_devices.app_version when it
-- reports a new version, so without this there is no record of when someone upgraded.
CREATE TABLE public.app_version_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  platform text NOT NULL,
  from_version text NOT NULL,
  to_version text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX app_version_changes_user_idx ON public.app_version_changes (user_id, changed_at DESC);
ALTER TABLE public.app_version_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_version_changes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.app_version_changes TO service_role;

-- SECURITY DEFINER: the phone updates its own device row but cannot write history itself.
CREATE FUNCTION private.record_app_version_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.app_version_changes (user_id, platform, from_version, to_version)
  VALUES (NEW.user_id, NEW.platform, OLD.app_version, NEW.app_version);
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.record_app_version_change() FROM PUBLIC, anon, authenticated;

-- Skips unreadable versions, and a phone passing to another account, which is not an upgrade.
CREATE TRIGGER push_devices_record_app_version_change
  AFTER UPDATE OF app_version ON public.push_devices
  FOR EACH ROW
  WHEN (
    OLD.user_id = NEW.user_id
    AND public.app_version_parts(OLD.app_version) <> public.app_version_parts(NEW.app_version)
  )
  EXECUTE FUNCTION private.record_app_version_change();
