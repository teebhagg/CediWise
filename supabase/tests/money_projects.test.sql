begin;
select plan(8);

insert into auth.users (id) values
  ('00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b2');

set local role authenticated;
set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select lives_ok($$
  insert into public.money_projects (id, user_id, kind, monthly_rent, advance_months, due_date, started_at)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'rent_advance', 500, 6, '2027-09-10', now())
$$, 'someone starts their own project');
select throws_ok($$
  insert into public.money_projects (id, user_id, kind, monthly_rent, advance_months, due_date, started_at)
  values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000a1', 'rent_advance', 500, 6, '2027-09-10', now())
$$, '23505', null, 'only one active project of a type');
select throws_ok($$
  insert into public.money_projects (id, user_id, kind, monthly_rent, advance_months, due_date, started_at)
  values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000b2', 'rent_advance', 500, 6, '2027-09-10', now())
$$, '42501', null, 'nobody starts a project for someone else');
select throws_ok($$ update public.money_projects set monthly_rent = 0 $$, '23514', null, 'rent must be above zero');
select throws_ok($$ delete from public.money_projects $$, '42501', null, 'projects are stopped, not deleted');

set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from public.money_projects), 0, 'another person sees none of it');

set local request.jwt.claims to '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
update public.money_projects set status = 'stopped';
select lives_ok($$
  insert into public.money_projects (id, user_id, kind, monthly_rent, advance_months, due_date, started_at)
  values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000a1', 'rent_advance', 600, 6, '2028-09-10', now())
$$, 'a new project can start after the last one stops');

reset role;
delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from public.money_projects where user_id = '00000000-0000-0000-0000-0000000000a1'), 0,
  'deleting the account deletes its projects');

select * from finish();
rollback;
