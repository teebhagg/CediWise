-- Serialize SME transaction corrections with optimistic revisions and durable
-- operation receipts. Receipts survive transaction deletion and cascade only
-- when the owning account is deleted.

ALTER TABLE public.sme_transactions
  ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS public.sme_transaction_mutation_receipts (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mutation_id uuid NOT NULL,
  transaction_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('created', 'corrected', 'deleted')),
  outcome text NOT NULL CHECK (outcome IN ('applied', 'no_op', 'deleted')),
  result_revision integer NOT NULL,
  result_data jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, mutation_id)
);

ALTER TABLE public.sme_transaction_mutation_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sme_transaction_mutation_receipts FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.prepare_sme_transaction_correction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  business_changed boolean;
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'SME transaction identity and owner cannot be changed';
  END IF;

  business_changed := (to_jsonb(OLD) - 'updated_at' - 'audit_reason' - 'revision')
    IS DISTINCT FROM (to_jsonb(NEW) - 'updated_at' - 'audit_reason' - 'revision');

  IF business_changed THEN
    NEW.revision := OLD.revision + 1;
    NEW.audit_reason := COALESCE(
      NULLIF(BTRIM(NEW.audit_reason), ''),
      'Reason not captured by this app version'
    );
  ELSE
    NEW.revision := OLD.revision;
    NEW.audit_reason := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_resurrected_sme_transaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.sme_transaction_audit_events event
    WHERE event.user_id = NEW.user_id
      AND event.transaction_id = NEW.id
      AND event.action = 'deleted'
  ) THEN
    RAISE EXCEPTION 'SME transaction ID has already been deleted';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.reject_resurrected_sme_transaction() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sme_transactions_reject_resurrection ON public.sme_transactions;
CREATE TRIGGER sme_transactions_reject_resurrection
  BEFORE INSERT ON public.sme_transactions
  FOR EACH ROW EXECUTE FUNCTION public.reject_resurrected_sme_transaction();

CREATE OR REPLACE FUNCTION public.sme_apply_transaction_mutation(
  p_user_id uuid,
  p_transaction_id uuid,
  p_mutation_id uuid,
  p_action text,
  p_expected_revision integer DEFAULT NULL,
  p_transaction jsonb DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_receipt public.sme_transaction_mutation_receipts%ROWTYPE;
  v_transaction public.sme_transactions%ROWTYPE;
  v_previous_revision integer;
  v_outcome text;
  v_applied_revision integer;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'SME transaction owner mismatch' USING ERRCODE = '42501';
  END IF;
  IF p_mutation_id IS NULL OR p_transaction_id IS NULL OR p_action IS NULL
     OR p_action NOT IN ('created', 'corrected', 'deleted') THEN
    RAISE EXCEPTION 'Invalid SME transaction mutation';
  END IF;

  -- Serialize receipt lookup and mutation application for this account. This
  -- makes concurrent delivery of the same operation return one durable receipt.
  PERFORM id FROM auth.users WHERE id = p_user_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SME transaction owner does not exist' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_receipt
  FROM public.sme_transaction_mutation_receipts
  WHERE user_id = p_user_id AND mutation_id = p_mutation_id;
  IF FOUND THEN
    IF v_receipt.transaction_id <> p_transaction_id OR v_receipt.action <> p_action THEN
      RAISE EXCEPTION 'SME mutation ID was reused for a different operation';
    END IF;
    IF v_receipt.action = 'deleted' THEN
      RETURN jsonb_build_object(
        'status', v_receipt.outcome,
        'revision', v_receipt.result_revision,
        'applied_revision', v_receipt.result_revision,
        'transaction', v_receipt.result_data
      );
    END IF;
    SELECT * INTO v_transaction
    FROM public.sme_transactions
    WHERE id = p_transaction_id AND user_id = p_user_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('status', 'already_deleted');
    END IF;
    RETURN jsonb_build_object(
      'status', v_receipt.outcome,
      'revision', v_transaction.revision,
      'applied_revision', v_receipt.result_revision,
      'transaction', to_jsonb(v_transaction) - 'audit_reason'
    );
  END IF;

  IF p_action = 'created' THEN
    IF p_transaction IS NULL THEN
      RAISE EXCEPTION 'Create mutation requires a transaction payload';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.sme_transaction_audit_events event
      WHERE event.user_id = p_user_id
        AND event.transaction_id = p_transaction_id
        AND event.action = 'deleted'
    ) THEN
      RETURN jsonb_build_object('status', 'already_deleted');
    END IF;

    -- A pre-migration client may have committed the stable row ID before
    -- losing its acknowledgement. Accept that exact row as the create result.
    SELECT * INTO v_transaction
    FROM public.sme_transactions
    WHERE id = p_transaction_id
    FOR UPDATE;
    IF FOUND THEN
      IF v_transaction.user_id <> p_user_id THEN
        RETURN jsonb_build_object('status', 'not_found');
      END IF;
      IF v_transaction.type IS DISTINCT FROM p_transaction->>'type'
         OR v_transaction.amount IS DISTINCT FROM (p_transaction->>'amount')::numeric
         OR v_transaction.description IS DISTINCT FROM p_transaction->>'description'
         OR v_transaction.category IS DISTINCT FROM p_transaction->>'category'
         OR v_transaction.transaction_date IS DISTINCT FROM (p_transaction->>'transaction_date')::date
         OR v_transaction.payment_method IS DISTINCT FROM p_transaction->>'payment_method'
         OR v_transaction.vat_applicable IS DISTINCT FROM COALESCE((p_transaction->>'vat_applicable')::boolean, false)
         OR v_transaction.notes IS DISTINCT FROM p_transaction->>'notes' THEN
        RETURN jsonb_build_object(
          'status', 'conflict',
          'revision', v_transaction.revision,
          'transaction', to_jsonb(v_transaction) - 'audit_reason'
        );
      END IF;
      v_outcome := 'applied';
      v_applied_revision := 1;
    ELSE
      INSERT INTO public.sme_transactions (
        id, user_id, type, amount, description, category, transaction_date,
        payment_method, vat_applicable, vat_amount, notes
      ) VALUES (
        p_transaction_id, p_user_id,
        p_transaction->>'type',
        (p_transaction->>'amount')::numeric,
        p_transaction->>'description',
        p_transaction->>'category',
        (p_transaction->>'transaction_date')::date,
        p_transaction->>'payment_method',
        COALESCE((p_transaction->>'vat_applicable')::boolean, false),
        COALESCE((p_transaction->>'vat_amount')::numeric, 0),
        p_transaction->>'notes'
      ) RETURNING * INTO v_transaction;
      v_outcome := 'applied';
      v_applied_revision := v_transaction.revision;
    END IF;
  ELSE
    SELECT * INTO v_transaction
    FROM public.sme_transactions
    WHERE id = p_transaction_id AND user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      IF EXISTS (
        SELECT 1 FROM public.sme_transaction_audit_events event
        WHERE event.user_id = p_user_id
          AND event.transaction_id = p_transaction_id
          AND event.action = 'deleted'
      ) THEN
        RETURN jsonb_build_object('status', 'already_deleted');
      END IF;
      RETURN jsonb_build_object('status', 'not_found');
    END IF;

    IF p_expected_revision IS NULL OR v_transaction.revision <> p_expected_revision THEN
      RETURN jsonb_build_object(
        'status', 'conflict',
        'revision', v_transaction.revision,
        'transaction', to_jsonb(v_transaction) - 'audit_reason'
      );
    END IF;

    IF p_action = 'deleted' THEN
      DELETE FROM public.sme_transactions
      WHERE id = p_transaction_id AND user_id = p_user_id;
      v_outcome := 'deleted';
      v_applied_revision := v_transaction.revision;
    ELSE
      IF p_transaction IS NULL THEN
        RAISE EXCEPTION 'Correction mutation requires a transaction payload';
      END IF;
      v_previous_revision := v_transaction.revision;
      UPDATE public.sme_transactions SET
        type = CASE WHEN p_transaction ? 'type' THEN p_transaction->>'type' ELSE v_transaction.type END,
        amount = CASE WHEN p_transaction ? 'amount' THEN (p_transaction->>'amount')::numeric ELSE v_transaction.amount END,
        description = CASE WHEN p_transaction ? 'description' THEN p_transaction->>'description' ELSE v_transaction.description END,
        category = CASE WHEN p_transaction ? 'category' THEN p_transaction->>'category' ELSE v_transaction.category END,
        transaction_date = CASE WHEN p_transaction ? 'transaction_date' THEN (p_transaction->>'transaction_date')::date ELSE v_transaction.transaction_date END,
        payment_method = CASE WHEN p_transaction ? 'payment_method' THEN p_transaction->>'payment_method' ELSE v_transaction.payment_method END,
        vat_applicable = CASE WHEN p_transaction ? 'vat_applicable' THEN (p_transaction->>'vat_applicable')::boolean ELSE v_transaction.vat_applicable END,
        vat_amount = CASE
          WHEN p_transaction ? 'amount' OR p_transaction ? 'vat_applicable' THEN
            CASE
              WHEN CASE WHEN p_transaction ? 'vat_applicable' THEN (p_transaction->>'vat_applicable')::boolean ELSE v_transaction.vat_applicable END
              THEN
                round(
                  (CASE WHEN p_transaction ? 'amount' THEN (p_transaction->>'amount')::numeric ELSE v_transaction.amount END) / 6,
                  2
                )
              ELSE 0
            END
          WHEN p_transaction ? 'vat_amount' THEN (p_transaction->>'vat_amount')::numeric
          ELSE v_transaction.vat_amount
        END,
        notes = CASE WHEN p_transaction ? 'notes' THEN p_transaction->>'notes' ELSE v_transaction.notes END,
        audit_reason = p_reason
      WHERE id = p_transaction_id AND user_id = p_user_id
      RETURNING * INTO v_transaction;
      v_outcome := CASE WHEN v_transaction.revision = v_previous_revision THEN 'no_op' ELSE 'applied' END;
      v_applied_revision := v_transaction.revision;
    END IF;
  END IF;

  INSERT INTO public.sme_transaction_mutation_receipts (
    user_id, mutation_id, transaction_id, action, outcome, result_revision, result_data
  ) VALUES (
    p_user_id, p_mutation_id, p_transaction_id, p_action,
    v_outcome, v_applied_revision, to_jsonb(v_transaction) - 'audit_reason'
  );

  RETURN jsonb_build_object(
    'status', v_outcome,
    'revision', v_transaction.revision,
    'applied_revision', v_applied_revision,
    'transaction', to_jsonb(v_transaction) - 'audit_reason'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sme_apply_transaction_mutation(uuid, uuid, uuid, text, integer, jsonb, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.sme_apply_transaction_mutation(uuid, uuid, uuid, text, integer, jsonb, text)
  TO authenticated;

COMMENT ON TABLE public.sme_transaction_mutation_receipts IS
  'Owner-scoped durable SME mutation idempotency receipts; removed with the owning account.';
