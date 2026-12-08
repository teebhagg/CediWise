-- Record which authenticated dashboard administrator attested to each published rule.
-- Existing rows remain readable; no verifier identity is fabricated for legacy rules.
alter table public.tax_config
  add column if not exists validated_by uuid references auth.users(id) on delete restrict;

create index if not exists tax_config_validated_by_idx
  on public.tax_config (validated_by)
  where validated_by is not null;

-- Older validation timestamps did not identify an attesting admin. Clear those
-- timestamps so a real admin must verify the row before it is republished.
update public.tax_config
set validated_at = null
where validated_by is null
  and validated_at is not null;

create or replace function public.enforce_active_tax_config_provenance()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'active' and lower(new.country) = 'ghana' then
    if new.bracket_period is distinct from 'monthly'
      or new.effective_from is null
      or new.effective_from > current_date
      or nullif(trim(new.rule_version), '') is null
      or new.source_url is null
      or new.source_url !~* '^https://(([a-z0-9-]+[.])*gov[.]gh|([a-z0-9-]+[.])*ssnit[.]org[.]gh)(/|$)'
      or new.validated_at is null
      or new.validated_by is null then
      raise exception 'Active Ghana tax config requires monthly brackets and complete verified provenance';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tax_config_active_provenance_guard on public.tax_config;
create trigger tax_config_active_provenance_guard
  before insert or update on public.tax_config
  for each row execute function public.enforce_active_tax_config_provenance();
