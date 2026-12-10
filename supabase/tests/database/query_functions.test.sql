-- Behaviour of the query functions the app calls. Every expected value is computed from
-- whatever sales are loaded, so these tests pass on the 2,000-sale seed and on the full data.
-- The full-data figures are checked against pandas separately in notebooks/02_check_numbers.ipynb.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- Date windows -----------------------------------------------------------------------------

select is(public.data_through(), (select max(sale_date) from public.sales),
  'data_through is the latest sale date');

select is(
  (select count(*) from public.filtered_sales(null, public.data_through(), public.data_through(), null, null, null)),
  (select count(*) from public.sales where sale_date = public.data_through()),
  'a one-day window includes both ends');

select is(
  (select count(*) from public.filtered_sales(null, null, null, null, null, null)),
  (select count(*) from public.sales where sale_date between '2023-01-01' and public.data_through()),
  'the default window runs from 1 Jan 2023 to the data cutoff');

-- area_summary -----------------------------------------------------------------------------

create temp table busiest as
  select area_id from public.sales
  where sale_date between '2025-01-01' and '2025-12-31'
  group by area_id order by count(*) desc, area_id limit 1;

select results_eq(
  $$ select sales, median_price_aed, median_price_per_sqft, off_plan_share
     from public.area_summary((select array_agg(area_id) from busiest), '2025-01-01', '2025-12-31') $$,
  $$ select count(*),
            round(percentile_cont(0.5) within group (order by price_aed)::numeric, 2),
            round((percentile_cont(0.5) within group (order by price_per_sqm) * 0.09290304)::numeric, 2),
            round(avg(is_off_plan::int), 4)
     from public.sales
     where area_id = (select area_id from busiest) and sale_date between '2025-01-01' and '2025-12-31' $$,
  'area_summary matches a direct calculation for the busiest area of 2025');

select is(
  (select sum(sales) from public.area_summary(p_property_type => 'Unit', p_bedrooms => 1, p_off_plan => false)),
  (select count(*)::numeric from public.sales
   where property_type = 'Unit' and bedrooms = 1 and not is_off_plan
     and sale_date between '2023-01-01' and public.data_through()),
  'area_summary applies property type, bedroom and off-plan filters');

select is_empty(
  $$ select 1 from public.area_summary(array[330, 441]) where area_id not in (330, 441) $$,
  'area_summary returns only the areas asked for');

-- price_trend ------------------------------------------------------------------------------

select throws_ok(
  $$ select * from public.price_trend(p_bucket => 'week') $$,
  'P0001', 'p_bucket must be month, quarter or year, not week',
  'price_trend rejects an unknown bucket');

select results_eq(
  $$ select sales, median_price_per_sqft
     from public.price_trend(p_from => '2025-01-01', p_to => '2025-12-31', p_bucket => 'year') $$,
  $$ select count(*), round((percentile_cont(0.5) within group (order by price_per_sqm) * 0.09290304)::numeric, 2)
     from public.sales where sale_date between '2025-01-01' and '2025-12-31' $$,
  'a yearly trend over one year gives the all-Dubai figure for that year');

select is(
  (select count(*) from public.price_trend(p_from => '2025-01-01', p_to => '2025-12-31', p_bucket => 'quarter')),
  (select count(distinct date_trunc('quarter', sale_date)) from public.sales
   where sale_date between '2025-01-01' and '2025-12-31'),
  'quarterly buckets: one row per quarter with sales');

-- top_areas --------------------------------------------------------------------------------

select throws_ok(
  $$ select * from public.top_areas(p_metric => 'rent') $$,
  'P0001', 'p_metric must be sales, median_price_aed, median_price_per_sqm or off_plan_share, not rent',
  'top_areas rejects an unknown metric');

select ok(
  (select count(*) from public.top_areas(p_limit => 500, p_min_sales => 1)) <= 50,
  'top_areas returns at most 50 rows');

select is(
  (select count(*) from public.top_areas(p_limit => 0, p_min_sales => 1)), 1::bigint,
  'top_areas returns at least one row');

select is_empty(
  $$ select 1 from public.top_areas(p_metric => 'median_price_per_sqm', p_limit => 50, p_min_sales => 5)
     where sales < 5 $$,
  'top_areas leaves out areas below the minimum number of sales');

select ok(
  (select bool_and(sales >= next_sales) from (
     select sales, lead(sales) over (order by rank) as next_sales
     from public.top_areas(p_metric => 'sales', p_limit => 50, p_min_sales => 1)) x
   where next_sales is not null),
  'top_areas ranks highest first by default');

select ok(
  (select bool_and(m <= next_m) from (
     select median_price_per_sqm as m, lead(median_price_per_sqm) over (order by rank) as next_m
     from public.top_areas(p_metric => 'median_price_per_sqm', p_limit => 50, p_min_sales => 1,
                           p_ascending => true)) x
   where next_m is not null),
  'p_ascending ranks lowest first');

select is(
  (select array_agg(rank order by rank) from public.top_areas(p_limit => 5, p_min_sales => 1)),
  (select array_agg(i::bigint order by i) from generate_series(1, least(5,
     (select count(distinct area_id) from public.sales where sale_date >= '2023-01-01')::int)) i),
  'ranks run 1, 2, 3 without gaps');

-- compare_periods --------------------------------------------------------------------------

select results_eq(
  $$ select sales_change_pct, median_price_change_pct, median_price_per_sqm_change_pct
     from public.compare_periods('2025-01-01', '2025-12-31', '2025-01-01', '2025-12-31') $$,
  $$ values (0.00::numeric, 0.00::numeric, 0.00::numeric) $$,
  'a period compared with itself shows no change');

select is(
  (select sales_change_pct from public.compare_periods('2024-01-01', '2024-12-31', '2025-01-01', '2025-12-31')),
  (select round(100.0 * (b - a) / a, 2) from (
     select count(*) filter (where sale_date between '2024-01-01' and '2024-12-31') as a,
            count(*) filter (where sale_date between '2025-01-01' and '2025-12-31') as b
     from public.sales) x),
  'sales_change_pct is the percentage change from period A to period B');

select results_eq(
  $$ select a_from, a_to, b_from, b_to
     from public.compare_periods('2025-01-01', '2025-12-08', '2026-01-01', '2026-12-08') $$,
  $$ values ('2025-01-01'::date, '2025-12-08'::date, '2026-01-01'::date, '2026-12-08'::date) $$,
  'compare_periods reports the windows it used');

-- resolve_area, text only (the app does not embed queries) ----------------------------------

select is((select area_id from public.resolve_area('Dubai Marina', null, 1, false)), 330,
  'Dubai Marina resolves to Marsa Dubai');
select is((select area_id from public.resolve_area('Jumeirah Village Circle', null, 1, false)), 441,
  'Jumeirah Village Circle resolves to Al Barsha South Fourth');
select is((select area_id from public.resolve_area('Busines Bay', null, 1, false)), 526,
  'a typo still finds Business Bay');
select is((select area_id from public.resolve_area('الخليج التجاري', null, 1, false)), 526,
  'Arabic input finds Business Bay');
select is((select area_id from public.resolve_area('Jumeirah Village Triangle', null, 1, false)), 442,
  'Jumeirah Village Triangle resolves to Al Barsha South Fifth');

-- The filter written into each function -------------------------------------------------------
-- price_trend, area_summary and compare_periods repeat filtered_sales' filter inline (see
-- migration 20261210000005), so each copy is checked against it with every argument in use.

select is(
  (select sum(sales) from public.price_trend(
     (select array_agg(area_id) from busiest), '2024-01-01', '2025-06-30', 'quarter', 'Unit', 1, true)),
  (select count(*)::numeric from public.filtered_sales(
     (select array_agg(area_id) from busiest), '2024-01-01', '2025-06-30', 'Unit', 1, true)),
  'price_trend counts the same sales as filtered_sales');

select is(
  (select sum(sales) from public.area_summary(null, '2025-03-01', null, 'Villa', null, false)),
  (select count(*)::numeric from public.filtered_sales(null, '2025-03-01', null, 'Villa', null, false)),
  'area_summary counts the same sales as filtered_sales');

select is(
  (select array[a_sales, b_sales] from public.compare_periods(
     '2024-01-01', '2024-06-30', '2025-01-01', '2025-06-30', null, 'Unit', 2, null)),
  array[
    (select count(*) from public.filtered_sales(null, '2024-01-01', '2024-06-30', 'Unit', 2, null)),
    (select count(*) from public.filtered_sales(null, '2025-01-01', '2025-06-30', 'Unit', 2, null))],
  'compare_periods counts the same sales as filtered_sales in both windows');

-- One aggregate per group ---------------------------------------------------------------------
-- Migration 20261210000006 takes each bucket's (price_trend) or area's (area_summary) medians
-- separately. Each case is checked against a plain group by over filtered_sales, including
-- buckets cut short by the window.

select results_eq(
  $$ select * from public.price_trend(p_bucket => 'quarter', p_off_plan => true) $$,
  $$ select date_trunc('quarter', sale_date)::date, count(*),
            round(percentile_cont(0.5) within group (order by price_aed)::numeric, 2),
            round(percentile_cont(0.5) within group (order by price_per_sqm)::numeric, 2),
            round((percentile_cont(0.5) within group (order by price_per_sqm) * 0.09290304)::numeric, 2)
     from public.filtered_sales(null, null, null, null, null, true)
     group by 1 order by 1 $$,
  'price_trend matches a plain group by: every quarter, off-plan');

select results_eq(
  $$ select * from public.price_trend(
       (select array_agg(area_id) from busiest), '2024-03-15', '2025-02-10', 'month', 'Unit', 1, null) $$,
  $$ select date_trunc('month', sale_date)::date, count(*),
            round(percentile_cont(0.5) within group (order by price_aed)::numeric, 2),
            round(percentile_cont(0.5) within group (order by price_per_sqm)::numeric, 2),
            round((percentile_cont(0.5) within group (order by price_per_sqm) * 0.09290304)::numeric, 2)
     from public.filtered_sales((select array_agg(area_id) from busiest), '2024-03-15', '2025-02-10', 'Unit', 1, null)
     group by 1 order by 1 $$,
  'price_trend matches a plain group by: months from mid-month to mid-month, with filters');

select results_eq(
  $$ select * from public.price_trend(p_bucket => 'year') $$,
  $$ select date_trunc('year', sale_date)::date, count(*),
            round(percentile_cont(0.5) within group (order by price_aed)::numeric, 2),
            round(percentile_cont(0.5) within group (order by price_per_sqm)::numeric, 2),
            round((percentile_cont(0.5) within group (order by price_per_sqm) * 0.09290304)::numeric, 2)
     from public.filtered_sales(null, null, null, null, null, null)
     group by 1 order by 1 $$,
  'price_trend matches a plain group by: every year');

select throws_ok(
  $$ select * from public.price_trend(p_bucket => null) $$,
  'P0001', 'p_bucket must be month, quarter or year, not <NULL>',
  'price_trend rejects a null bucket');

select results_eq(
  $$ select area_id, sales, median_price_aed, median_price_per_sqm, median_price_per_sqft, off_plan_share
     from public.area_summary(null, '2025-01-01', '2025-12-31') $$,
  $$ select area_id, count(*),
            round(percentile_cont(0.5) within group (order by price_aed)::numeric, 2),
            round(percentile_cont(0.5) within group (order by price_per_sqm)::numeric, 2),
            round((percentile_cont(0.5) within group (order by price_per_sqm) * 0.09290304)::numeric, 2),
            round(avg(is_off_plan::int), 4)
     from public.filtered_sales(null, '2025-01-01', '2025-12-31', null, null, null)
     group by area_id order by count(*) desc, area_id $$,
  'area_summary matches a plain group by for every area in 2025');

select * from finish();
rollback;
