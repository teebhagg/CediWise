-- Lesson rows for the ten lessons bundled in the mobile app. Progress and quiz
-- attempts reference public.lessons, so these must exist before release.
-- Content stays null: the app shows its bundled copy.
insert into public.lessons
  (id, title, module, difficulty, duration_minutes, languages, tags, calculator_id, sources, version, last_updated)
values
  ('mod01-budgeting-04', 'Budgeting When Your Pay Changes', 'MOD-01', 'beginner', 8, '{en}', '{"budget","irregular income","traders"}', 'budget-builder-v1', '[{"organization": "Bank of Ghana", "url": "https://www.bog.gov.gh"}]'::jsonb, '1.0.0', '2026-12-18'),
  ('mod01-budgeting-05', 'Family Requests Without Going Broke', 'MOD-01', 'beginner', 7, '{en}', '{"budget","family","funerals"}', null, '[{"organization": "Bank of Ghana", "url": "https://www.bog.gov.gh"}]'::jsonb, '1.0.0', '2026-12-18'),
  ('mod01-savings-03', 'Saving With a Susu Collector Safely', 'MOD-01', 'beginner', 7, '{en}', '{"susu","saving","safety"}', 'savings-goal-v1', '[{"organization": "Bank of Ghana", "url": "https://www.bog.gov.gh"}]'::jsonb, '1.0.0', '2026-12-18'),
  ('mod01-savings-04', 'Saving for a Rent Advance', 'MOD-01', 'beginner', 8, '{en}', '{"rent","saving","housing"}', 'savings-goal-v1', '[{"organization": "Rent Act, 1963 (Act 220), section 25", "url": "https://rcd.gov.gh"}]'::jsonb, '1.0.0', '2026-12-18'),
  ('mod02-tax-06', 'Read Your Payslip Line by Line', 'MOD-02', 'intermediate', 10, '{en}', '{"payslip","PAYE","SSNIT"}', 'paye-ssnit-v1', '[{"organization": "Ghana Revenue Authority", "url": "https://gra.gov.gh"}]'::jsonb, '1.0.0', '2026-12-18'),
  ('mod03-invest-07', 'Prices Rise: What Happens to Savings', 'MOD-03', 'intermediate', 8, '{en}', '{"inflation","saving","returns"}', null, '[{"organization": "Bank of Ghana", "url": "https://www.bog.gov.gh"}]'::jsonb, '1.0.0', '2026-12-18'),
  ('mod04-mobile-05', 'What a MoMo Loan Really Costs', 'MOD-04', 'intermediate', 8, '{en}', '{"loan","momo","fees"}', 'loan-amortization-v1', '[{"organization": "Bank of Ghana", "url": "https://www.bog.gov.gh"}]'::jsonb, '1.0.0', '2026-12-18'),
  ('mod05-sme-07', 'Is Your Stall Really Making Profit?', 'MOD-05', 'beginner', 9, '{en}', '{"profit","trader","records"}', null, '[{"organization": "Ghana Enterprises Agency", "url": "https://gea.gov.gh"}]'::jsonb, '1.0.0', '2026-12-18'),
  ('mod07-fraud-04', 'Is This MoMo Message Real?', 'MOD-07', 'beginner', 6, '{en}', '{"fraud","momo","scam"}', null, '[{"organization": "Cyber Security Authority", "url": "https://csa.gov.gh"}]'::jsonb, '1.0.0', '2026-12-18'),
  ('mod08-credit-05', 'Before You Guarantee a Loan', 'MOD-08', 'intermediate', 8, '{en}', '{"guarantor","credit","debt"}', null, '[{"organization": "Bank of Ghana", "url": "https://www.bog.gov.gh"}]'::jsonb, '1.0.0', '2026-12-18')
on conflict (id) do nothing;
