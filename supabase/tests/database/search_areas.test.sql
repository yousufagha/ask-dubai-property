-- The suggestion box search: abbreviations, first letters, typos and Arabic.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

select is_empty(
  $$ select al.alias from public.area_aliases al
     where not exists (select 1 from public.area_names n where n.area_id = al.area_id and n.name = al.name) $$,
  'every abbreviation points at an area name that exists'
);

select is((select area_id from public.search_areas('JVC') limit 1), 441, 'JVC finds Jumeirah Village Circle');
select is((select area_id from public.search_areas('dso') limit 1), 484, 'abbreviations ignore case');
select is(
  (select area_id from public.search_areas('jum') limit 1), 441,
  'first letters find the busiest matching area first'
);
select is(
  (select area_id from public.search_areas('  Jumeirah Village Tri ') limit 1), 442,
  'surrounding spaces are ignored'
);
select is((select area_id from public.search_areas('Busines Bay') limit 1), 526, 'a typo falls back to resolve_area');
select is((select area_id from public.search_areas('الخليج') limit 1), 526, 'Arabic first letters work');
select is_empty($$ select * from public.search_areas('j') $$, 'one character returns nothing');
select is_empty($$ select * from public.search_areas('%%') $$, 'LIKE wildcards are not treated as wildcards');
select is(
  (select count(*) from public.search_areas('dubai', 20)),
  (select count(distinct area_id) from public.search_areas('dubai', 20)),
  'one row per area'
);
select is((select count(*)::int from public.search_areas('dubai', 3)), 3, 'p_limit caps the rows');

select * from finish();
rollback;
