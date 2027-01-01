-- Internal notes on support cases, and a link from email replies to their case.
-- The new foreign keys briefly lock auth.users, support_cases and email_campaigns.
SET lock_timeout = '3s';

CREATE TABLE public.support_case_notes (
  id uuid PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES public.support_cases(id) ON DELETE CASCADE,
  author_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  body text NOT NULL CHECK (body = btrim(body) AND char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX support_case_notes_case_created_idx
  ON public.support_case_notes(case_id, created_at DESC, id DESC);
CREATE INDEX support_case_notes_author_idx
  ON public.support_case_notes(author_user_id);

ALTER TABLE public.support_case_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_case_notes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.support_case_notes TO service_role;

-- p_note_id comes from the client, so repeating a lost request cannot add the note twice.
CREATE FUNCTION private.admin_add_support_case_note(
  p_note_id uuid,
  p_case_id uuid,
  p_body text,
  p_actor_user_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_body text := btrim(p_body);
  v_existing public.support_case_notes%ROWTYPE;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;
  IF p_note_id IS NULL OR p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Note ID and actor are required' USING ERRCODE = '22023';
  END IF;
  IF v_body IS NULL OR char_length(v_body) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'Notes must be between 1 and 2000 characters' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.support_cases WHERE id = p_case_id) THEN
    RAISE EXCEPTION 'Support case not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.support_case_notes (id, case_id, author_user_id, body)
  VALUES (p_note_id, p_case_id, p_actor_user_id, v_body)
  ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO v_existing FROM public.support_case_notes WHERE id = p_note_id;
    IF v_existing.case_id IS DISTINCT FROM p_case_id OR
       v_existing.author_user_id IS DISTINCT FROM p_actor_user_id OR
       v_existing.body IS DISTINCT FROM v_body THEN
      RAISE EXCEPTION 'Note ID was already used for a different note' USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN p_note_id;
END;
$$;

CREATE FUNCTION public.admin_add_support_case_note(
  p_note_id uuid,
  p_case_id uuid,
  p_body text,
  p_actor_user_id uuid
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT private.admin_add_support_case_note(p_note_id, p_case_id, p_body, p_actor_user_id);
$$;

REVOKE ALL ON FUNCTION private.admin_add_support_case_note(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_add_support_case_note(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.admin_add_support_case_note(uuid, uuid, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_add_support_case_note(uuid, uuid, text, uuid) TO service_role;

-- After a reply, an active case waits on the customer. The status is checked under the row
-- lock, so a case an admin closes while the email is sending stays closed.
CREATE FUNCTION private.admin_mark_support_case_waiting(p_case_id uuid, p_actor_user_id uuid, p_request_key uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_case public.support_cases%ROWTYPE;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_case FROM public.support_cases WHERE id = p_case_id FOR UPDATE;
  IF v_case.status IN ('open', 'in_progress') THEN
    PERFORM private.admin_update_support_case(p_case_id,
      jsonb_build_object('status', 'waiting', 'requestKey', p_request_key), v_case.reason_code, p_actor_user_id);
  END IF;
  RETURN coalesce((SELECT status = 'waiting' FROM public.support_cases WHERE id = p_case_id), false);
END;
$$;
CREATE FUNCTION public.admin_mark_support_case_waiting(p_case_id uuid, p_actor_user_id uuid, p_request_key uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.admin_mark_support_case_waiting(p_case_id, p_actor_user_id, p_request_key); $$;
REVOKE ALL ON FUNCTION private.admin_mark_support_case_waiting(uuid, uuid, uuid),
  public.admin_mark_support_case_waiting(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.admin_mark_support_case_waiting(uuid, uuid, uuid),
  public.admin_mark_support_case_waiting(uuid, uuid, uuid) TO service_role;

-- Cases outlive a deleted account for the 12-month retention period, but notes are
-- free text and may describe the person, so they go when the account does.
CREATE FUNCTION private.delete_support_case_notes_on_user_erasure()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.support_case_notes WHERE case_id = NEW.id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.delete_support_case_notes_on_user_erasure() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER support_case_notes_user_erasure
AFTER UPDATE OF user_id ON public.support_cases
FOR EACH ROW
WHEN (OLD.user_id IS NOT NULL AND NEW.user_id IS NULL)
EXECUTE FUNCTION private.delete_support_case_notes_on_user_erasure();

ALTER TABLE public.email_campaigns
  ADD COLUMN source_support_case_id uuid REFERENCES public.support_cases(id) ON DELETE SET NULL;
CREATE INDEX email_campaigns_support_case_idx
  ON public.email_campaigns(source_support_case_id, created_at DESC)
  WHERE source_support_case_id IS NOT NULL;

ALTER TABLE public.email_campaigns DROP CONSTRAINT IF EXISTS email_campaigns_source_check;
ALTER TABLE public.email_campaigns ADD CONSTRAINT email_campaigns_source_check
  CHECK (source IN ('users_tab', 'user_profile', 'app_feedback', 'emails_section', 'support_case', 'website_report'));

RESET lock_timeout;
