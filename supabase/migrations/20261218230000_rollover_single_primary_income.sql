-- Rollover baseline: count one primary-like income row, matching the app.
-- Before this, every primary-like row was summed, inflating automatic savings.
create or replace function budget_history_private.monthly_net_income_for_budget(
  p_user_id uuid,
  p_as_of date
) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  income_source record;
  tax_rule record;
  bracket jsonb;
  bracket_count integer;
  bracket_index integer;
  gross_cents numeric;
  ssnit_cents numeric;
  chargeable_cents numeric;
  remaining_cents numeric;
  band_width_cents numeric;
  rate numeric;
  previous_rate numeric := -1;
  rate_units numeric;
  paye_numerator numeric;
  paye_cents numeric;
  net_cents numeric;
  monthly_net numeric := 0;
  bracket_is_open boolean;
  keep_primary_id uuid;
begin
  -- Same rule as the app's dedupePrimaryIncomeSources: one primary-like row counts
  -- (newest updated_at wins); the other primary-like rows are ignored.
  select i.id into keep_primary_id
  from public.income_sources i
  where i.user_id = p_user_id
    and (i.type = 'primary' or pg_catalog.lower(pg_catalog.btrim(i.name)) in ('primary income', 'primary salary'))
  order by i.updated_at desc, i.id desc
  limit 1;

  for income_source in
    select i.id, i.type, i.name, i.amount, i.apply_deductions
    from public.income_sources i
    where i.user_id = p_user_id
    order by i.id
  loop
    if (income_source.type = 'primary' or pg_catalog.lower(pg_catalog.btrim(income_source.name)) in ('primary income', 'primary salary'))
       and income_source.id is distinct from keep_primary_id then
      continue;
    end if;

    if income_source.type = 'primary' and income_source.apply_deductions then
      select t.employee_ssnit_rate, t.ssnit_monthly_cap, t.paye_brackets,
             t.bracket_period, t.rule_version, t.source_url, t.validated_at
      into tax_rule
      from public.tax_config t
      where t.country = 'ghana'
        and t.status = 'active'
        and t.effective_from <= p_as_of
        and t.validated_at is not null
        and t.validated_at <= pg_catalog.now()
        and nullif(pg_catalog.btrim(t.rule_version), '') is not null
        and (
          pg_catalog.lower(t.source_url) ~ '^https://([a-z0-9-]+[.])*gov[.]gh(/|$)'
          or pg_catalog.lower(t.source_url) ~ '^https://([a-z0-9-]+[.])*ssnit[.]org[.]gh(/|$)'
        )
      order by t.effective_from desc, t.updated_at desc
      limit 1
      for share;
      if not found or tax_rule.bracket_period is distinct from 'monthly' then
        raise exception 'verified current Ghana tax rules are unavailable for automatic budget rollover' using errcode = '55000';
      end if;
      if pg_catalog.jsonb_typeof(tax_rule.paye_brackets) is distinct from 'array'
         or pg_catalog.jsonb_array_length(tax_rule.paye_brackets) = 0
         or tax_rule.employee_ssnit_rate < 0 or tax_rule.employee_ssnit_rate > 1
         or tax_rule.ssnit_monthly_cap <= 0 then
        raise exception 'active Ghana tax rule is malformed' using errcode = '22023';
      end if;

      gross_cents := pg_catalog.round(income_source.amount * 100);
      if gross_cents < 0 or gross_cents > 100000000000000 then
        raise exception 'income amount is outside the supported range' using errcode = '22003';
      end if;
      ssnit_cents := pg_catalog.floor((
        least(gross_cents, pg_catalog.round(tax_rule.ssnit_monthly_cap * 100))
          * pg_catalog.round(tax_rule.employee_ssnit_rate * 1000000) + 500000
      ) / 1000000);
      chargeable_cents := greatest(0, gross_cents - ssnit_cents);
      remaining_cents := chargeable_cents;
      paye_numerator := 0;
      bracket_count := pg_catalog.jsonb_array_length(tax_rule.paye_brackets);
      bracket_index := 0;
      bracket_is_open := false;
      previous_rate := -1;

      for bracket in select value from pg_catalog.jsonb_array_elements(tax_rule.paye_brackets)
      loop
        bracket_index := bracket_index + 1;
        if pg_catalog.jsonb_typeof(bracket -> 'rate') is distinct from 'number'
           or not (bracket ? 'band_width') then
          raise exception 'active Ghana tax bracket is malformed' using errcode = '22023';
        end if;
        rate := (bracket ->> 'rate')::numeric;
        if rate < 0 or rate > 1 or rate < previous_rate then
          raise exception 'active Ghana tax bracket rate is invalid' using errcode = '22023';
        end if;
        previous_rate := rate;
        rate_units := pg_catalog.round(rate * 1000000);

        if pg_catalog.jsonb_typeof(bracket -> 'band_width') = 'null' then
          if bracket_index <> bracket_count then
            raise exception 'only the last Ghana tax bracket may be open ended' using errcode = '22023';
          end if;
          band_width_cents := remaining_cents;
          bracket_is_open := true;
        else
          if pg_catalog.jsonb_typeof(bracket -> 'band_width') is distinct from 'number' then
            raise exception 'active Ghana tax bracket width is invalid' using errcode = '22023';
          end if;
          band_width_cents := pg_catalog.round((bracket ->> 'band_width')::numeric * 100);
          if band_width_cents <= 0 then
            raise exception 'active Ghana tax bracket width must be positive' using errcode = '22023';
          end if;
        end if;
        if remaining_cents > 0 then
          paye_numerator := paye_numerator + least(remaining_cents, band_width_cents) * rate_units;
          remaining_cents := greatest(0, remaining_cents - band_width_cents);
        end if;
      end loop;
      if not bracket_is_open or remaining_cents > 0 then
        raise exception 'active Ghana tax brackets do not cover the full salary range' using errcode = '22023';
      end if;
      paye_cents := pg_catalog.floor((paye_numerator + 500000) / 1000000);
      net_cents := greatest(0, gross_cents - ssnit_cents - paye_cents);
      monthly_net := monthly_net + net_cents / 100;
    else
      monthly_net := monthly_net + income_source.amount;
    end if;
  end loop;
  return pg_catalog.round(monthly_net, 2);
end;
$$;
revoke all on function budget_history_private.monthly_net_income_for_budget(uuid, date) from public, anon, authenticated, service_role;
