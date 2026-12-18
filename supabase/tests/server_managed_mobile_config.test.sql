begin;

select plan(15);

insert into auth.users (id, aud, role, email, encrypted_password)
values
  ('00000000-0000-0000-0000-000000000781', 'authenticated', 'authenticated', 'mobile-config-a@example.invalid', ''),
  ('00000000-0000-0000-0000-000000000782', 'authenticated', 'authenticated', 'mobile-config-b@example.invalid', '');

insert into public.literacy_quizzes (lesson_id, locale, version, questions, source_label, is_published)
values
  ('mobile-config-published-quiz', 'en', '1.0.0', '[{"id":"q1","question":"Q?"}]', 'Fixture', true),
  ('mobile-config-draft-quiz', 'en', '1.0.0', '[{"id":"q2","question":"Q?"}]', 'Fixture', false);
insert into public.literacy_glossary (id, locale, version, term, definition, is_published)
values
  ('mobile-config-published-term', 'en', '1.0.0', 'Published term', 'Definition', true),
  ('mobile-config-draft-term', 'en', '1.0.0', 'Draft term', 'Definition', false);
insert into public.subscriptions (user_id, plan, status)
values ('00000000-0000-0000-0000-000000000781', 'budget', 'active');

select has_column('public', 'app_versions', 'minimum_supported_version', 'app update floor column exists');
select has_column('public', 'tax_config', 'effective_from', 'tax effective date column exists');
select has_column('public', 'tax_config', 'nhif_transfer_rate', 'NHIF transfer input is stored in the tax row');
-- A fresh database has no active Ghana row, so assert that none carries another value.
select ok(
  not exists (select 1 from public.tax_config where country = 'ghana' and status = 'active' and nhif_transfer_rate is distinct from 0.025),
  'active Ghana NHIF transfer value remains unchanged'
);

set local role anon;
select is((select count(*)::integer from public.literacy_quizzes), 1, 'anon reads published quizzes only');
select is((select count(*)::integer from public.literacy_glossary), 1, 'anon reads published glossary terms only');
select throws_ok(
  $$insert into public.literacy_glossary (id, version, term, definition) values ('anon-write', '1.0.0', 'x', 'x')$$,
  '42501', null, 'anon cannot publish glossary content'
);
select ok(not has_table_privilege('anon', 'public.literacy_content_history', 'select'), 'anon cannot inspect publish history');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000781', true);
select is((select count(*)::integer from public.subscriptions), 1, 'account can read its own subscription');
-- Old app versions keep an UPDATE column grant for their trial upsert; with no UPDATE policy it changes nothing.
update public.subscriptions set plan = 'sme' where user_id = '00000000-0000-0000-0000-000000000781';
select is(
  (select plan from public.subscriptions where user_id = '00000000-0000-0000-0000-000000000781'),
  'budget', 'account cannot change its own entitlement'
);
select throws_ok(
  $$insert into public.subscriptions (user_id, plan, status) values ('00000000-0000-0000-0000-000000000782', 'sme', 'active')$$,
  '42501', null, 'account cannot create another entitlement'
);
select ok(not has_table_privilege('authenticated', 'public.literacy_quizzes', 'insert'), 'mobile client cannot publish quiz content');
select ok(not has_table_privilege('authenticated', 'public.literacy_content_history', 'select'), 'mobile client cannot inspect publish history');

select ok(has_table_privilege('service_role', 'public.literacy_quizzes', 'insert'), 'server role can publish quiz content');
select ok(has_table_privilege('service_role', 'public.literacy_content_history', 'insert'), 'server role can append content audit history');

select * from finish();
rollback;
