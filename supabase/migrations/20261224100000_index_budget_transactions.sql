-- One table per file: locking several tables in one migration can deadlock with cascading deletes.
SET lock_timeout = '3s';
CREATE INDEX IF NOT EXISTS budget_transactions_cycle_id_idx ON public.budget_transactions (cycle_id);
CREATE INDEX IF NOT EXISTS budget_transactions_category_id_idx ON public.budget_transactions (category_id);
CREATE INDEX IF NOT EXISTS budget_transactions_debt_id_idx ON public.budget_transactions (debt_id) WHERE debt_id IS NOT NULL;
RESET lock_timeout;
