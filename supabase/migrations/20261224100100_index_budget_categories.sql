-- One table per file: locking several tables in one migration can deadlock with cascading deletes.
SET lock_timeout = '3s';
CREATE INDEX IF NOT EXISTS budget_categories_cycle_id_idx ON public.budget_categories (cycle_id);
RESET lock_timeout;
