begin;

select plan(9);

insert into auth.users (id, aud, role, email, encrypted_password)
values ('00000000-0000-0000-0000-000000000783', 'authenticated', 'authenticated', 'ai-quota@example.invalid', '');

set local role service_role;
select is(
  (select allowed from public.reserve_ai_chat_message('00000000-0000-0000-0000-000000000783', date '2026-11-28', 'Africa/Accra', 2, '00000000-0000-0000-0000-000000000791')),
  true,
  'first request reserves the first slot'
);
select is(
  (select used from public.reserve_ai_chat_message('00000000-0000-0000-0000-000000000783', date '2026-11-28', 'Africa/Accra', 2, '00000000-0000-0000-0000-000000000792')),
  2,
  'second request atomically reserves the final slot'
);
select is(
  (select allowed from public.reserve_ai_chat_message('00000000-0000-0000-0000-000000000783', date '2026-11-28', 'Africa/Accra', 2, '00000000-0000-0000-0000-000000000793')),
  false,
  'limit is enforced before a third request can proceed'
);
select is(public.release_ai_chat_message('00000000-0000-0000-0000-000000000791'), true, 'failed request releases its reservation');
select is(public.release_ai_chat_message('00000000-0000-0000-0000-000000000791'), false, 'reservation release is idempotent');
select is(
  (select used from public.reserve_ai_chat_message('00000000-0000-0000-0000-000000000783', date '2026-11-28', 'Africa/Accra', 2, '00000000-0000-0000-0000-000000000794')),
  2,
  'released slot can be reserved again'
);
select is(public.complete_ai_chat_message('00000000-0000-0000-0000-000000000792'), true, 'successful request commits its reservation');
select is(public.release_ai_chat_message('00000000-0000-0000-0000-000000000792'), false, 'completed request cannot be released');
select is(
  (select message_count from public.ai_chat_usage_daily where user_id = '00000000-0000-0000-0000-000000000783' and usage_date = date '2026-11-28'),
  2,
  'usage total counts completed and in-flight messages exactly once'
);

select * from finish();
rollback;
