-- Write the sales filter into each query function instead of calling filtered_sales().
--
-- Postgres can't inline a function that has a SET clause, and filtered_sales() sets
-- search_path. So every call ran it as a separate step: on the free plan, price_trend copied all
-- 390,978 off-plan sales to a 40 MB temp file before grouping them, took about 1.2 s, and four
-- such calls at once (the page's first load) passed the anon role's 3 s statement timeout.
-- Written into the query, the same filter takes about 0.8 s. Dropping the SET clause instead
-- would make the security advisor warn (function_search_path_mutable), so the filter is repeated,
-- and tests in query_functions.test.sql check each copy against filtered_sales().
--
-- data_through() is wrapped in (select ...) so Postgres runs it once per query, not once per row,
-- and compare_periods marks its shared CTE "not materialized" so it is not copied either.

create or replace function public.price_trend(
  p_area_ids integer[] default null,
  p_from date default null,
  p_to date default null,
  p_bucket text default 'month',
  p_property_type text default null,
  p_bedrooms integer default null,
  p_off_plan boolean default null
)
returns table (
  period date,
  sales bigint,
  median_price_aed numeric,
  median_price_per_sqm numeric,
  median_price_per_sqft numeric
)
language plpgsql stable
set search_path = ''
as $$
begin
  if p_bucket not in ('month', 'quarter', 'year') then
    raise exception 'p_bucket must be month, quarter or year, not %', p_bucket;
  end if;
  return query
  select date_trunc(p_bucket, s.sale_date)::date,
         count(*),
         round(percentile_cont(0.5) within group (order by s.price_aed)::numeric, 2),
         round(percentile_cont(0.5) within group (order by s.price_per_sqm)::numeric, 2),
         round((percentile_cont(0.5) within group (order by s.price_per_sqm) * 0.09290304)::numeric, 2)
  from public.sales s
  where s.sale_date between coalesce(p_from, date '2023-01-01') and coalesce(p_to, (select public.data_through()))
    and (p_area_ids is null or s.area_id = any (p_area_ids))
    and (p_property_type is null or s.property_type = p_property_type)
    and (p_bedrooms is null or s.bedrooms = p_bedrooms)
    and (p_off_plan is null or s.is_off_plan = p_off_plan)
  group by 1
  order by 1;
end;
$$;

create or replace function public.area_summary(
  p_area_ids integer[] default null,
  p_from date default null,
  p_to date default null,
  p_property_type text default null,
  p_bedrooms integer default null,
  p_off_plan boolean default null
)
returns table (
  area_id integer,
  area_name_en text,
  area_name_ar text,
  sales bigint,
  median_price_aed numeric,
  median_price_per_sqm numeric,
  median_price_per_sqft numeric,
  off_plan_share numeric
)
language sql stable
set search_path = ''
as $$
  -- Group first, then add the names. The planner can't see the arguments here, guesses that
  -- only a handful of sales match, and given the join first, compared every sale with every area.
  select a.id, a.name_en, a.name_ar, x.sales, x.median_price_aed, x.median_price_per_sqm,
         x.median_price_per_sqft, x.off_plan_share
  from (
    select s.area_id,
           count(*) as sales,
           round(percentile_cont(0.5) within group (order by s.price_aed)::numeric, 2) as median_price_aed,
           round(percentile_cont(0.5) within group (order by s.price_per_sqm)::numeric, 2) as median_price_per_sqm,
           round((percentile_cont(0.5) within group (order by s.price_per_sqm) * 0.09290304)::numeric, 2) as median_price_per_sqft,
           round(avg(s.is_off_plan::int), 4) as off_plan_share
    from public.sales s
    where s.sale_date between coalesce(p_from, date '2023-01-01') and coalesce(p_to, (select public.data_through()))
      and (p_area_ids is null or s.area_id = any (p_area_ids))
      and (p_property_type is null or s.property_type = p_property_type)
      and (p_bedrooms is null or s.bedrooms = p_bedrooms)
      and (p_off_plan is null or s.is_off_plan = p_off_plan)
    group by s.area_id
  ) x
  join public.areas a on a.id = x.area_id
  order by x.sales desc, a.id
$$;

create or replace function public.compare_periods(
  p_a_from date,
  p_a_to date,
  p_b_from date,
  p_b_to date,
  p_area_ids integer[] default null,
  p_property_type text default null,
  p_bedrooms integer default null,
  p_off_plan boolean default null
)
returns table (
  a_from date, a_to date, a_sales bigint, a_median_price_aed numeric, a_median_price_per_sqm numeric,
  b_from date, b_to date, b_sales bigint, b_median_price_aed numeric, b_median_price_per_sqm numeric,
  sales_change_pct numeric, median_price_change_pct numeric, median_price_per_sqm_change_pct numeric
)
language sql stable
set search_path = ''
as $$
  with matching as not materialized (
    select s.*
    from public.sales s
    where (p_area_ids is null or s.area_id = any (p_area_ids))
      and (p_property_type is null or s.property_type = p_property_type)
      and (p_bedrooms is null or s.bedrooms = p_bedrooms)
      and (p_off_plan is null or s.is_off_plan = p_off_plan)
  ), a as (
    select count(*) n,
           percentile_cont(0.5) within group (order by s.price_aed) p,
           percentile_cont(0.5) within group (order by s.price_per_sqm) ppsqm
    from matching s
    where s.sale_date between coalesce(p_a_from, date '2023-01-01') and coalesce(p_a_to, (select public.data_through()))
  ), b as (
    select count(*) n,
           percentile_cont(0.5) within group (order by s.price_aed) p,
           percentile_cont(0.5) within group (order by s.price_per_sqm) ppsqm
    from matching s
    where s.sale_date between coalesce(p_b_from, date '2023-01-01') and coalesce(p_b_to, (select public.data_through()))
  )
  select p_a_from, p_a_to, a.n, round(a.p::numeric, 2), round(a.ppsqm::numeric, 2),
         p_b_from, p_b_to, b.n, round(b.p::numeric, 2), round(b.ppsqm::numeric, 2),
         round(100.0 * (b.n - a.n) / nullif(a.n, 0), 2),
         round((100.0 * (b.p - a.p) / nullif(a.p, 0))::numeric, 2),
         round((100.0 * (b.ppsqm - a.ppsqm) / nullif(a.ppsqm, 0))::numeric, 2)
  from a, b
$$;

comment on function public.filtered_sales(integer[], date, date, text, integer, boolean) is
  'The filter every query function applies, kept as a reference and for tests. The query functions repeat it inline because a function with a SET clause cannot be inlined.';
