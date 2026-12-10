-- Ask Dubai Property: the fixed set of query functions the app calls.
-- No SQL is written at run time. The question builder picks one of these functions and fills in its arguments.
--
-- Conventions
--   * Date windows are inclusive at both ends. p_to defaults to the last date in the data.
--   * p_area_ids null means all of Dubai. Several ids are combined (used when one name maps to several areas).
--   * Prices are medians per transaction. Price per sq ft = price per sq m x 0.09290304.

create or replace function public.data_through()
returns date
language sql stable
set search_path = ''
as $$ select max(sale_date) from public.sales $$;

create or replace function public.dataset_info()
returns table (key text, value text)
language sql stable
set search_path = ''
as $$ select m.key, m.value from public.dataset_meta m order by m.key $$;

-- Shared filter used by every query function.
create or replace function public.filtered_sales(
  p_area_ids integer[],
  p_from date,
  p_to date,
  p_property_type text,
  p_bedrooms integer,
  p_off_plan boolean
)
returns setof public.sales
language sql stable
set search_path = ''
as $$
  select s.*
  from public.sales s
  where s.sale_date between coalesce(p_from, date '2023-01-01') and coalesce(p_to, public.data_through())
    and (p_area_ids is null or s.area_id = any (p_area_ids))
    and (p_property_type is null or s.property_type = p_property_type)
    and (p_bedrooms is null or s.bedrooms = p_bedrooms)
    and (p_off_plan is null or s.is_off_plan = p_off_plan)
$$;

-- Medians over time, one row per month, quarter or year.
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
  from public.filtered_sales(p_area_ids, p_from, p_to, p_property_type, p_bedrooms, p_off_plan) s
  group by 1
  order by 1;
end;
$$;

-- One row per area: volume, medians and off-plan share. Use for single-area facts and comparisons.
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
  select a.id, a.name_en, a.name_ar,
         count(*),
         round(percentile_cont(0.5) within group (order by s.price_aed)::numeric, 2),
         round(percentile_cont(0.5) within group (order by s.price_per_sqm)::numeric, 2),
         round((percentile_cont(0.5) within group (order by s.price_per_sqm) * 0.09290304)::numeric, 2),
         round(avg(s.is_off_plan::int), 4)
  from public.filtered_sales(p_area_ids, p_from, p_to, p_property_type, p_bedrooms, p_off_plan) s
  join public.areas a on a.id = s.area_id
  group by a.id, a.name_en, a.name_ar
  order by count(*) desc, a.id
$$;

-- Rank areas by a metric. Areas with fewer than p_min_sales sales are left out.
create or replace function public.top_areas(
  p_metric text default 'sales',
  p_from date default null,
  p_to date default null,
  p_limit integer default 10,
  p_min_sales integer default 30,
  p_ascending boolean default false,
  p_property_type text default null,
  p_bedrooms integer default null,
  p_off_plan boolean default null
)
returns table (
  rank bigint,
  area_id integer,
  area_name_en text,
  area_name_ar text,
  sales bigint,
  median_price_aed numeric,
  median_price_per_sqm numeric,
  median_price_per_sqft numeric,
  off_plan_share numeric
)
language plpgsql stable
set search_path = ''
as $$
begin
  if p_metric not in ('sales', 'median_price_aed', 'median_price_per_sqm', 'off_plan_share') then
    raise exception 'p_metric must be sales, median_price_aed, median_price_per_sqm or off_plan_share, not %', p_metric;
  end if;
  return query
  with s as (
    select x.*,
           case p_metric
             when 'sales' then x.sales::numeric
             when 'median_price_aed' then x.median_price_aed
             when 'median_price_per_sqm' then x.median_price_per_sqm
             else x.off_plan_share
           end as metric
    from public.area_summary(null, p_from, p_to, p_property_type, p_bedrooms, p_off_plan) x
    where x.sales >= p_min_sales
  )
  select row_number() over (order by
           case when p_ascending then s.metric end asc,
           case when not p_ascending then s.metric end desc,
           s.area_id),
         s.area_id, s.area_name_en, s.area_name_ar, s.sales,
         s.median_price_aed, s.median_price_per_sqm, s.median_price_per_sqft, s.off_plan_share
  from s
  order by 1
  limit greatest(1, least(p_limit, 50));
end;
$$;

-- Two windows side by side with percentage changes. Use for "this year versus last year":
-- the caller must pass windows of equal length (for example 1 Jan to the data cutoff in both years).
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
  with a as (
    select count(*) n,
           percentile_cont(0.5) within group (order by s.price_aed) p,
           percentile_cont(0.5) within group (order by s.price_per_sqm) ppsqm
    from public.filtered_sales(p_area_ids, p_a_from, p_a_to, p_property_type, p_bedrooms, p_off_plan) s
  ), b as (
    select count(*) n,
           percentile_cont(0.5) within group (order by s.price_aed) p,
           percentile_cont(0.5) within group (order by s.price_per_sqm) ppsqm
    from public.filtered_sales(p_area_ids, p_b_from, p_b_to, p_property_type, p_bedrooms, p_off_plan) s
  )
  select p_a_from, p_a_to, a.n, round(a.p::numeric, 2), round(a.ppsqm::numeric, 2),
         p_b_from, p_b_to, b.n, round(b.p::numeric, 2), round(b.ppsqm::numeric, 2),
         round(100.0 * (b.n - a.n) / nullif(a.n, 0), 2),
         round((100.0 * (b.p - a.p) / nullif(a.p, 0))::numeric, 2),
         round((100.0 * (b.ppsqm - a.ppsqm) / nullif(a.ppsqm, 0))::numeric, 2)
  from a, b
$$;

-- Hybrid area lookup: exact name, trigram (typos, Arabic spelling variants), full-text search
-- (English or Arabic config) and, when an embedding is passed, vector similarity.
-- Results are fused with Reciprocal Rank Fusion and returned one row per DLD area.
create or replace function public.resolve_area(
  p_query text,
  p_query_embedding extensions.vector(384) default null,
  p_limit integer default 5,
  p_use_vector boolean default true,
  p_rrf_k integer default 50
)
returns table (
  area_id integer,
  area_name_en text,
  area_name_ar text,
  matched_name text,
  match_kind text,
  share_of_area numeric,
  score numeric
)
language sql stable
set search_path = ''
as $$
  with q as (
    select trim(p_query) as t,
           case when p_query ~ '[؀-ۿ]' then 'arabic' else 'english' end::regconfig as cfg
  ),
  exact as (
    select n.id, 1 as r, 2.0 as w
    from public.area_names n, q
    where lower(n.name) = lower(q.t)
  ),
  trgm as (
    select n.id, row_number() over (order by extensions.similarity(n.name, q.t) desc, n.id) as r, 1.0 as w
    from public.area_names n, q
    where n.name operator(extensions.%) q.t
    order by extensions.similarity(n.name, q.t) desc, n.id
    limit 20
  ),
  fts as (
    select n.id, row_number() over (order by ts_rank(n.fts, tq) desc, n.id) as r, 1.0 as w
    from public.area_names n, q, websearch_to_tsquery(q.cfg, q.t) tq
    where n.fts @@ tq
    order by ts_rank(n.fts, tq) desc, n.id
    limit 20
  ),
  vec as (
    select n.id, row_number() over (order by n.embedding operator(extensions.<#>) p_query_embedding, n.id) as r, 1.0 as w
    from public.area_names n
    where p_use_vector and p_query_embedding is not null and n.embedding is not null
    order by n.embedding operator(extensions.<#>) p_query_embedding, n.id
    limit 20
  ),
  fused as (
    select x.id, sum(x.w / (p_rrf_k + x.r)) as score
    from (
      select * from exact union all select * from trgm
      union all select * from fts union all select * from vec
    ) x
    group by x.id
  ),
  best_per_area as (
    select distinct on (n.area_id)
           n.area_id, n.name, n.kind, n.share_of_area, f.score
    from fused f
    join public.area_names n on n.id = f.id
    order by n.area_id, f.score desc, n.kind desc
  )
  select b.area_id, a.name_en, a.name_ar, b.name, b.kind, b.share_of_area, round(b.score, 5)
  from best_per_area b
  join public.areas a on a.id = b.area_id
  order by b.score desc, a.sales_count desc
  limit greatest(1, least(p_limit, 20))
$$;
