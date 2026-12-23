-- Give the owner-scoped budget tables a user_id index and evaluate auth.uid()
-- once per statement instead of once per row. Policy semantics are unchanged.
-- Tables are small, so plain CREATE INDEX is quick; keep the lock wait bounded.
SET LOCAL lock_timeout = '3s';

CREATE INDEX IF NOT EXISTS budget_categories_user_id_idx ON public.budget_categories (user_id);
CREATE INDEX IF NOT EXISTS income_sources_user_id_idx ON public.income_sources (user_id);
CREATE INDEX IF NOT EXISTS savings_goals_user_id_idx ON public.savings_goals (user_id);
CREATE INDEX IF NOT EXISTS utility_logs_user_id_idx ON public.utility_logs (user_id);

ALTER POLICY budget_categories_self ON public.budget_categories
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
ALTER POLICY budget_cycles_self ON public.budget_cycles
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
ALTER POLICY budget_transactions_self ON public.budget_transactions
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
ALTER POLICY income_sources_self ON public.income_sources
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
ALTER POLICY savings_goals_self ON public.savings_goals
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
ALTER POLICY utility_logs_self ON public.utility_logs
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
ALTER POLICY vault_deposits_self ON public.vault_deposits
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
ALTER POLICY debt_payments_select_own ON public.debt_payments
  USING (user_id = (SELECT auth.uid()));
