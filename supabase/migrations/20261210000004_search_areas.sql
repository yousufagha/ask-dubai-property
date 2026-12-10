-- Area search for the question builder's suggestion box.
--
-- resolve_area handles whole names and typos, but finds nothing for the first few letters of a name
-- ("jum") or for common abbreviations ("JVC"). search_areas adds both, then falls back to resolve_area
-- (text only) for anything else.

-- Abbreviations people use for DLD master projects. Each row points at one row of public.area_names.
-- There is no foreign key, so that scripts/load_full_data.sh can truncate and reload area_names;
-- the database tests check that every alias still points at a name that exists.
create table public.area_aliases (
  alias text primary key,
  area_id integer not null,
  name text not null
);

alter table public.area_aliases enable row level security;
create policy "public read" on public.area_aliases for select to anon, authenticated using (true);

insert into public.area_aliases (alias, area_id, name) values
  ('JVC', 441, 'Jumeirah Village Circle'),
  ('JVT', 442, 'Jumeirah Village Triangle'),
  ('DSO', 484, 'Silicon Oasis'),
  ('DIFC', 332, 'Dubai International Financial Center');

-- Suggestions for what someone has typed so far, one row per DLD area, best first:
--   0. an abbreviation from public.area_aliases
--   1. a name equal to the text
--   2. a name starting with the text
--   3. a name with a later word starting with the text
--   4. resolve_area's text-only matches (typos, spelling variants), in resolve_area's order
-- In tiers 0 to 3, busier areas come first. Fewer than 2 characters returns nothing.
create or replace function public.search_areas(p_query text, p_limit integer default 8)
returns table (
  area_id integer,
  area_name_en text,
  area_name_ar text,
  matched_name text,
  match_kind text,
  share_of_area numeric
)
language sql stable
set search_path = ''
as $$
  with q as (
    select lower(btrim(p_query)) as t
    where char_length(btrim(p_query)) >= 2
  ),
  candidates as (
    select n.area_id, n.name, n.kind, n.share_of_area, 0 as tier, 0::bigint as pos
    from q
    join public.area_aliases al on lower(al.alias) = q.t
    join public.area_names n on n.area_id = al.area_id and n.name = al.name
    union all
    select n.area_id, n.name, n.kind, n.share_of_area,
           case when lower(n.name) = q.t then 1
                when starts_with(lower(n.name), q.t) then 2
                else 3 end,
           0::bigint
    from q, public.area_names n
    where strpos(' ' || lower(n.name), ' ' || q.t) > 0
    union all
    select r.area_id, r.matched_name, r.match_kind, r.share_of_area, 4, r.pos
    from q, public.resolve_area(p_query, null, p_limit, false) with ordinality
      as r(area_id, area_name_en, area_name_ar, matched_name, match_kind, share_of_area, score, pos)
  ),
  best_per_area as (
    select distinct on (c.area_id) c.area_id, c.name, c.kind, c.share_of_area, c.tier, c.pos
    from candidates c
    order by c.area_id, c.tier, c.pos, c.kind = 'official' desc, c.share_of_area desc nulls first, c.name
  )
  select b.area_id, a.name_en, a.name_ar, b.name, b.kind, b.share_of_area
  from best_per_area b
  join public.areas a on a.id = b.area_id
  order by b.tier, b.pos, a.sales_count desc, b.area_id
  limit greatest(1, least(p_limit, 20))
$$;
