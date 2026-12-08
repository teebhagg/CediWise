-- Keep an immutable, owner-scoped history of SME transaction creation,
-- correction and deletion. Account deletion cascades through user_id.

ALTER TABLE public.sme_transactions
  ADD COLUMN IF NOT EXISTS audit_reason text;

CREATE TABLE IF NOT EXISTS public.sme_transaction_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  transaction_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('created', 'corrected', 'deleted')),
  reason text,
  before_data jsonb,
  after_data jsonb,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sme_transaction_audit_events_owner_time_idx
  ON public.sme_transaction_audit_events (user_id, recorded_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS sme_transaction_audit_events_transaction_time_idx
  ON public.sme_transaction_audit_events (transaction_id, recorded_at DESC, id DESC);

ALTER TABLE public.sme_transaction_audit_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sme_transaction_audit_events_select_own
  ON public.sme_transaction_audit_events;
CREATE POLICY sme_transaction_audit_events_select_own
  ON public.sme_transaction_audit_events
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON public.sme_transaction_audit_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.sme_transaction_audit_events TO authenticated;
GRANT SELECT ON public.sme_transaction_audit_events TO service_role;

CREATE OR REPLACE FUNCTION public.capture_sme_transaction_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.sme_transaction_audit_events (
      user_id, transaction_id, action, after_data
    ) VALUES (
      NEW.user_id, NEW.id, 'created', to_jsonb(NEW) - 'audit_reason'
    );
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(OLD) - 'updated_at' - 'audit_reason')
      IS DISTINCT FROM (to_jsonb(NEW) - 'updated_at' - 'audit_reason') THEN
      INSERT INTO public.sme_transaction_audit_events (
        user_id, transaction_id, action, reason, before_data, after_data
      ) VALUES (
        NEW.user_id,
        NEW.id,
        'corrected',
        NEW.audit_reason,
        to_jsonb(OLD) - 'updated_at' - 'audit_reason',
        to_jsonb(NEW) - 'updated_at' - 'audit_reason'
      );

      -- The reason is part of the immutable event, not current row state.
      -- This nested update changes no business fields and cannot add an event.
      UPDATE public.sme_transactions
         SET audit_reason = NULL
       WHERE id = NEW.id AND user_id = NEW.user_id AND audit_reason IS NOT NULL;
    END IF;
    RETURN NEW;
  ELSE
    -- Account deletion runs through the service-role auth admin API. Do not
    -- recreate audit data while that account's cascade is removing its rows.
    IF auth.uid() = OLD.user_id THEN
      INSERT INTO public.sme_transaction_audit_events (
        user_id, transaction_id, action, reason, before_data
      ) VALUES (
        OLD.user_id,
        OLD.id,
        'deleted',
        'Removed from ledger',
        to_jsonb(OLD) - 'audit_reason'
      );
    END IF;
    RETURN OLD;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.prepare_sme_transaction_correction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'SME transaction identity and owner cannot be changed';
    END IF;
    IF (to_jsonb(OLD) - 'updated_at' - 'audit_reason')
      IS DISTINCT FROM (to_jsonb(NEW) - 'updated_at' - 'audit_reason') THEN
      NEW.audit_reason := COALESCE(
        NULLIF(BTRIM(NEW.audit_reason), ''),
        'Reason not captured by this app version'
      );
    ELSE
      NEW.audit_reason := NULL;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_sme_transaction_audit_event() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prepare_sme_transaction_correction() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sme_transactions_audit_history
  ON public.sme_transactions;
CREATE TRIGGER sme_transactions_audit_history
  AFTER INSERT OR UPDATE OR DELETE ON public.sme_transactions
  FOR EACH ROW EXECUTE FUNCTION public.capture_sme_transaction_audit_event();

DROP TRIGGER IF EXISTS sme_transactions_prepare_correction
  ON public.sme_transactions;
CREATE TRIGGER sme_transactions_prepare_correction
  BEFORE UPDATE ON public.sme_transactions
  FOR EACH ROW EXECUTE FUNCTION public.prepare_sme_transaction_correction();

COMMENT ON TABLE public.sme_transaction_audit_events IS
  'Append-only for authenticated clients; rows are removed with the owning auth user.';
