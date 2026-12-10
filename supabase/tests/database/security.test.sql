-- Access rules: the data is public to read and closed to writes from the Data API roles.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select ok(
  (select bool_and(c.relrowsecurity) from pg_class c
   where c.relnamespace = 'public'::regnamespace
     and c.relname in ('areas', 'area_names', 'area_aliases', 'sales', 'dataset_meta')
   having count(*) = 5),
  'row level security is on for all five tables'
);

select is_empty(
  $$ select p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%') $$,
  'every function in public pins its search_path'
);

create temp table before_delete as select count(*) as n from public.sales;
grant select on before_delete to anon;

set local role anon;
select isnt_empty($$ select 1 from public.sales limit 1 $$, 'anon can read sales');
select throws_ok(
  $$ insert into public.dataset_meta (key, value) values ('test', 'test') $$,
  '42501', null, 'anon cannot insert'
);
select lives_ok($$ delete from public.sales $$, 'anon delete runs without error');
reset role;

select is(
  (select count(*) from public.sales), (select n from before_delete),
  'anon delete removed nothing'
);

select * from finish();
rollback;
