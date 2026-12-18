ALTER TABLE public.live_tbill_rates
  ADD COLUMN IF NOT EXISTS source_name text,
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS issue_date date,
  ADD COLUMN IF NOT EXISTS rate_basis text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'live_tbill_rates_provenance_state_check'
      AND conrelid = 'public.live_tbill_rates'::regclass
  ) THEN
    ALTER TABLE public.live_tbill_rates
      ADD CONSTRAINT live_tbill_rates_provenance_state_check
      CHECK (
        (
          source_name IS NULL AND source_url IS NULL AND
          issue_date IS NULL AND rate_basis IS NULL
        ) OR (
          source_name IS NOT NULL AND source_name = 'Bank of Ghana' AND
          source_url IS NOT NULL AND source_url ~* '^https://(www\.)?bog\.gov\.gh(/treasury-and-the-markets/treasury-bill-rates/?|/gog_auction_results(/.*)?|/wp-content/uploads/[0-9]{4}/[0-9]{2}/[^/?#]*(gog.*tender|auctresults)[^/?#]*\.pdf)$' AND
          issue_date IS NOT NULL AND
          rate_basis IS NOT NULL AND rate_basis = 'interest_rate'
        )
      );
  END IF;
END;
$$;
