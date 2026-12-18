-- Match the deterministic user/date/ID keyset order used by mobile history hydration.
-- Additive only; the legacy SME date index remains for older clients and queries.
CREATE INDEX IF NOT EXISTS budget_transactions_user_occurred_id_idx
  ON public.budget_transactions (user_id, occurred_at DESC, id ASC);

CREATE INDEX IF NOT EXISTS sme_transactions_user_date_id_idx
  ON public.sme_transactions (user_id, transaction_date DESC, id ASC);
