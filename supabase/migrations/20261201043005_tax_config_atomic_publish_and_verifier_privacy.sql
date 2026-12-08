-- Serialize reviewed tax-rule publication and make draft review revision-aware.
ALTER TABLE public.tax_config
  ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1;

CREATE OR REPLACE FUNCTION public.bump_tax_config_revision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  NEW.revision := OLD.revision + 1;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tax_config_revision_updated_at ON public.tax_config;
CREATE TRIGGER tax_config_revision_updated_at
  BEFORE UPDATE ON public.tax_config
  FOR EACH ROW EXECUTE FUNCTION public.bump_tax_config_revision();

-- Legacy active rules may have no verifier after the prior migration cleared
-- unattributed timestamps. Preserve their readability, allow only verifier
-- unlinking on published rows, and enforce provenance when drafts are activated.
CREATE OR REPLACE FUNCTION public.enforce_active_tax_config_provenance()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  entering_active boolean;
BEGIN
  entering_active := TG_OP = 'INSERT';
  IF TG_OP = 'UPDATE' THEN
    entering_active := OLD.status IS DISTINCT FROM 'active';
    IF OLD.status <> 'draft' THEN
      IF OLD.status = 'active' AND NEW.status = 'superseded'
        AND (to_jsonb(NEW) - ARRAY['status', 'updated_at', 'revision'])
          = (to_jsonb(OLD) - ARRAY['status', 'updated_at', 'revision']) THEN
        RETURN NEW;
      END IF;
      IF OLD.status IN ('active', 'superseded') AND NEW.status = OLD.status
        AND OLD.validated_by IS NOT NULL
        AND NEW.validated_by IS NULL
        AND (to_jsonb(NEW) - ARRAY['validated_by', 'updated_at', 'revision'])
          = (to_jsonb(OLD) - ARRAY['validated_by', 'updated_at', 'revision']) THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'Published tax configurations are immutable';
    END IF;
  END IF;

  IF NEW.status = 'active' AND lower(NEW.country) = 'ghana' AND entering_active THEN
    IF NEW.bracket_period IS DISTINCT FROM 'monthly'
      OR NEW.currency IS DISTINCT FROM 'GHS'
      OR NEW.effective_from IS NULL
      OR NEW.effective_from > current_date
      OR nullif(trim(NEW.rule_version), '') IS NULL
      OR NEW.source_url IS NULL
      OR NEW.source_url !~* '^https://(([a-z0-9-]+[.])*gov[.]gh|([a-z0-9-]+[.])*ssnit[.]org[.]gh)(/|[?#]|$)'
      OR NEW.validated_at IS NULL
      OR NEW.validated_by IS NULL THEN
      RAISE EXCEPTION 'Active Ghana tax config requires monthly GHS rules and verified provenance';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_published_tax_config_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.status <> 'draft' THEN
    RAISE EXCEPTION 'Published tax configurations cannot be deleted';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS tax_config_published_delete_guard ON public.tax_config;
CREATE TRIGGER tax_config_published_delete_guard
  BEFORE DELETE ON public.tax_config
  FOR EACH ROW EXECUTE FUNCTION public.prevent_published_tax_config_delete();

CREATE OR REPLACE FUNCTION public.activate_tax_config_draft(
  p_tax_config_id uuid,
  p_country text,
  p_expected_revision integer,
  p_actor_id uuid
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  candidate public.tax_config%ROWTYPE;
  activated_id uuid;
BEGIN
  IF p_actor_id IS NULL OR p_expected_revision IS NULL THEN
    RAISE EXCEPTION 'A reviewing admin and expected draft revision are required';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('tax_config:' || lower(btrim(p_country)), 0));

  SELECT * INTO candidate
  FROM public.tax_config
  WHERE id = p_tax_config_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Tax configuration not found'; END IF;
  IF candidate.status IS DISTINCT FROM 'draft'::public.config_status THEN
    RAISE EXCEPTION 'Only a draft tax configuration can be activated';
  END IF;
  IF lower(btrim(candidate.country)) IS DISTINCT FROM lower(btrim(p_country)) THEN
    RAISE EXCEPTION 'Country does not match this tax configuration';
  END IF;
  IF candidate.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Tax configuration changed after review; reload it before publishing';
  END IF;
  IF lower(btrim(candidate.country)) = 'ghana'
    AND (candidate.country <> 'ghana' OR candidate.currency <> 'GHS') THEN
    RAISE EXCEPTION 'Ghana tax configuration must use canonical country and currency codes';
  END IF;

  UPDATE public.tax_config
  SET status = 'superseded'
  WHERE lower(btrim(country)) = lower(btrim(candidate.country))
    AND status = 'active'
    AND id <> candidate.id;

  UPDATE public.tax_config
  SET status = 'active',
      validated_at = clock_timestamp(),
      validated_by = p_actor_id
  WHERE id = candidate.id
    AND status = 'draft'
    AND revision = p_expected_revision
  RETURNING id INTO activated_id;

  IF activated_id IS NULL THEN
    RAISE EXCEPTION 'Draft changed before activation; no rule was published';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.activate_tax_config_draft(uuid, text, integer, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_tax_config_draft(uuid, text, integer, uuid)
  TO service_role;

-- The public Data API needs calculation and provenance fields, never the
-- verifier's auth.users UUID. Dashboard actions use the service-role client.
REVOKE ALL PRIVILEGES ON TABLE public.tax_config FROM PUBLIC, anon, authenticated;
REVOKE SELECT (validated_by) ON TABLE public.tax_config FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  country,
  currency,
  year,
  status,
  bracket_period,
  employee_ssnit_rate,
  nhif_transfer_rate,
  ssnit_monthly_cap,
  paye_brackets,
  effective_from,
  rule_version,
  source_url,
  validated_at,
  updated_at
) ON TABLE public.tax_config TO anon, authenticated;

-- Auth account deletion must not be blocked by old rule provenance. The rule
-- remains verifiable by timestamp/source; a deleted admin's UUID is removed.
ALTER TABLE public.tax_config
  DROP CONSTRAINT IF EXISTS tax_config_validated_by_fkey;
ALTER TABLE public.tax_config
  ADD CONSTRAINT tax_config_validated_by_fkey
  FOREIGN KEY (validated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
