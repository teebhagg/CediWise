BEGIN;

-- Keep app-created and directly submitted transactions on the same cent and
-- VAT rules. VAT is derived from the inclusive total; client-supplied tax is
-- never trusted.
CREATE OR REPLACE FUNCTION public.derive_sme_transaction_vat_amount()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.amount IS NOT DISTINCT FROM OLD.amount
     AND NEW.vat_applicable IS NOT DISTINCT FROM OLD.vat_applicable THEN
    -- Do not rewrite historical VAT or reject a legacy amount when an unrelated
    -- field changes. VAT is server-derived only when its source values change.
    NEW.vat_amount := OLD.vat_amount;
    RETURN NEW;
  END IF;

  IF NEW.amount <= 0 OR NEW.amount <> round(NEW.amount, 2) THEN
    RAISE EXCEPTION USING
      ERRCODE = '22003',
      MESSAGE = 'SME transaction amount must be positive and limited to two decimal places';
  END IF;
  IF NEW.amount > 35184372088832.00 THEN
    RAISE EXCEPTION USING
      ERRCODE = '22003',
      MESSAGE = 'SME transaction amount exceeds the supported cent-precision limit';
  END IF;

  NEW.vat_amount := CASE
    WHEN NEW.vat_applicable THEN round(NEW.amount / 6, 2)
    ELSE 0
  END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.derive_sme_transaction_vat_amount() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sme_transactions_derive_vat_amount ON public.sme_transactions;
CREATE TRIGGER sme_transactions_derive_vat_amount
  BEFORE INSERT OR UPDATE ON public.sme_transactions
  FOR EACH ROW EXECUTE FUNCTION public.derive_sme_transaction_vat_amount();

COMMENT ON FUNCTION public.derive_sme_transaction_vat_amount() IS
  'Rejects new or changed SME amounts with sub-pesewa precision and derives VAT when the amount or VAT applicability changes.';

COMMIT;
