-- price_trend and area_summary take their medians one group at a time, so the page's charts no
-- longer write temp files.
--
-- On the free plan Postgres gets about 2 MB of work_mem. Both functions grouped first, which made
-- Postgres sort every matching sale before taking the medians: 390,978 rows for the off-plan
-- chart, far more than fits in 2 MB, so the sorts went to temp files on disk. Measured locally at
-- the same work_mem, one load of the page's seven chart calls wrote about 43 MiB of temp files.
-- The free plan's disk can burst to 261 MB/s but its baseline is 5 MB/s, so repeated page loads
-- can use up the burst budget, after which every query waits on disk.
--
-- Now each bucket (price_trend) or area (area_summary) is its own aggregate, joined laterally, so
-- the only sorts are each group's own medians. The two date indexes become covering indexes, so
-- each group reads just its slice of an index without visiting the table. At 2 MB of work_mem the
-- seven chart calls now write no temp files; price_trend's year buckets still spill, about a third
-- as much as before. The results are identical: pgTAP compares both with a plain group by.

drop index public.sales_date_idx;
create index sales_date_idx on public.sales (sale_date)
  include (is_off_plan, property_type, bedrooms, area_id, price_aed, price_per_sqm);

drop index public.sales_area_date_idx;
create index sales_area_date_idx on public.sales (area_id, sale_date)
  include (is_off_plan, property_type, bedrooms, price_aed, price_per_sqm);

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
declare
  v_from date := coalesce(p_from, date '2023-01-01');
  v_to date := coalesce(p_to, public.data_through());
  v_step interval;
begin
  if p_bucket is null or p_bucket not in ('month', 'quarter', 'year') then
    raise exception 'p_bucket must be month, quarter or year, not %', p_bucket;
  end if;
  v_step := case p_bucket when 'quarter' then interval '3 months' else ('1 ' || p_bucket)::interval end;

  return query
  select b.start::date, x.sales, x.median_price_aed, x.median_price_per_sqm, x.median_price_per_sqft
  from generate_series(date_trunc(p_bucket, v_from::timestamp), v_to::timestamp, v_step) as b(start)
  cross join lateral (
    select count(*) as sales,
           round(percentile_cont(0.5) within group (order by s.price_aed)::numeric, 2) as median_price_aed,
           round(percentile_cont(0.5) within group (order by s.price_per_sqm)::numeric, 2) as median_price_per_sqm,
           round((percentile_cont(0.5) within group (order by s.price_per_sqm) * 0.09290304)::numeric, 2) as median_price_per_sqft
    from public.sales s
    where s.sale_date >= greatest(b.start::date, v_from)
      and s.sale_date < (b.start + v_step)::date
      and s.sale_date <= v_to
      and (p_area_ids is null or s.area_id = any (p_area_ids))
      and (p_property_type is null or s.property_type = p_property_type)
      and (p_bedrooms is null or s.bedrooms = p_bedrooms)
      and (p_off_plan is null or s.is_off_plan = p_off_plan)
  ) x
  where x.sales > 0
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
  select a.id, a.name_en, a.name_ar, x.sales, x.median_price_aed, x.median_price_per_sqm,
         x.median_price_per_sqft, x.off_plan_share
  from public.areas a
  cross join lateral (
    select count(*) as sales,
           round(percentile_cont(0.5) within group (order by s.price_aed)::numeric, 2) as median_price_aed,
           round(percentile_cont(0.5) within group (order by s.price_per_sqm)::numeric, 2) as median_price_per_sqm,
           round((percentile_cont(0.5) within group (order by s.price_per_sqm) * 0.09290304)::numeric, 2) as median_price_per_sqft,
           round(avg(s.is_off_plan::int), 4) as off_plan_share
    from public.sales s
    where s.area_id = a.id
      and s.sale_date between coalesce(p_from, date '2023-01-01') and coalesce(p_to, (select public.data_through()))
      and (p_property_type is null or s.property_type = p_property_type)
      and (p_bedrooms is null or s.bedrooms = p_bedrooms)
      and (p_off_plan is null or s.is_off_plan = p_off_plan)
  ) x
  where (p_area_ids is null or a.id = any (p_area_ids))
    and x.sales > 0
  order by x.sales desc, a.id
$$;
