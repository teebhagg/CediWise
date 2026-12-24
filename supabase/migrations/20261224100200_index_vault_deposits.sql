-- One table per file: locking several tables in one migration can deadlock with cascading deletes.
SET lock_timeout = '3s';
CREATE INDEX IF NOT EXISTS vault_deposits_user_id_idx ON public.vault_deposits (user_id);
RESET lock_timeout;
