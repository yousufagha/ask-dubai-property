-- Ask Dubai Property: schema
-- Data: Dubai Land Department "Real Estate Transactions" open dataset, via data.dubai.
-- Area level only (no building, project or developer columns). See README for the filters.

create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- One row per DLD area (community), using DLD's official names.
create table public.areas (
  id integer primary key,              -- DLD area_id
  name_en text not null,
  name_ar text not null,
  sales_count integer not null         -- residential sales kept in public.sales
);

-- Every name a user might type for an area: the official English and Arabic names,
-- plus master project names (e.g. "Jumeirah Village Circle" for "Al Barsha South Fourth").
-- Master project names are used only as lookup keys; answers stay at area level.
create table public.area_names (
  id bigint generated always as identity primary key,
  area_id integer not null references public.areas (id),
  name text not null,
  lang text not null check (lang in ('en', 'ar')),
  kind text not null check (kind in ('official', 'master_project')),
  share_of_area numeric(5, 4),         -- share of the area's sales recorded under this name
  share_of_name numeric(5, 4),         -- share of this name's sales that fall in this area
  fts tsvector generated always as (
    case lang
      when 'ar' then to_tsvector('arabic', name)
      else to_tsvector('english', name)
    end
  ) stored,
  embedding extensions.vector(384),    -- gte-small (English only); null for Arabic names
  unique (area_id, name)
);

create index area_names_fts_idx on public.area_names using gin (fts);
create index area_names_trgm_idx on public.area_names using gin (name extensions.gin_trgm_ops);
create index area_names_embedding_idx on public.area_names
  using hnsw (embedding extensions.vector_ip_ops);

-- Residential market sales since 2023-01-01, after the documented filters.
create table public.sales (
  transaction_id text primary key,
  sale_date date not null,
  area_id integer not null references public.areas (id),
  procedure text not null,             -- Sell | Sell - Pre registration | Delayed Sell
  is_off_plan boolean not null,
  property_type text not null,         -- Unit | Villa
  property_sub_type text,              -- Flat | Villa | Stacked Townhouses | null
  rooms text,                          -- DLD label, e.g. "1 B/R", "Studio"; null if blank
  bedrooms smallint,                   -- Studio = 0, "N B/R" = N, otherwise null
  has_parking boolean,
  size_sqm numeric(12, 2) not null,
  price_aed numeric(16, 2) not null,
  price_per_sqm numeric(12, 2) not null
);

create index sales_area_date_idx on public.sales (area_id, sale_date);
create index sales_date_idx on public.sales (sale_date);

-- Facts about the loaded snapshot, shown with every answer (data cutoff, source, filters).
create table public.dataset_meta (
  key text primary key,
  value text not null
);

-- Public, read-only data: anyone may read, nobody may write through the API.
alter table public.areas enable row level security;
alter table public.area_names enable row level security;
alter table public.sales enable row level security;
alter table public.dataset_meta enable row level security;

create policy "public read" on public.areas for select to anon, authenticated using (true);
create policy "public read" on public.area_names for select to anon, authenticated using (true);
create policy "public read" on public.sales for select to anon, authenticated using (true);
create policy "public read" on public.dataset_meta for select to anon, authenticated using (true);
