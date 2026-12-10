#!/usr/bin/env bash
# Copy the full dataset from the local database to the Supabase project this repo is linked to.
#
# Replaces everything in areas, area_names, sales and dataset_meta on that project.
# Run ./scripts/load_full_data.sh and `npx supabase link` first.
#
# It needs no database password: the SQL goes through `supabase db query --remote`, which uses
# your CLI login. That route refused a 6 MB request (HTTP 413) and took 2 MB, so the sales go in
# 6,600 at a time. The area_names embeddings stay behind; the web app doesn't use them.
set -euo pipefail
cd "$(dirname "$0")/.."

project_id=$(sed -nE 's/^ *"project_id": *"([^"]+)".*/\1/p' supabase/config.jsonc | head -1)
container="supabase_db_${project_id}"
project_ref=$(cat supabase/.temp/project-ref)
run_psql() { docker exec "$container" psql -U postgres -d postgres -X -A -t -q -v ON_ERROR_STOP=1 "$@"; }
run_remote() {
  local result
  result=$(npx supabase db query --remote --yes -f "$1" 2>&1)
  if [[ "$result" != *'"rows": []'* ]]; then
    echo "$result" | tail -3 >&2
    exit 1
  fi
}

total=$(run_psql -c "select count(*) from public.sales")
read -r -p "Replace the data on project ${project_ref} with the ${total} local sales? [y/N] " answer
[[ "$answer" == "y" ]] || exit 1

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

{
  echo "truncate public.sales, public.area_names, public.dataset_meta, public.areas restart identity;"
  run_psql -c "select format('insert into public.areas (id, name_en, name_ar, sales_count) select id, name_en, name_ar, sales_count from json_populate_recordset(null::public.areas, %L);', json_agg(a order by id)) from public.areas a"
  run_psql -c "select format('insert into public.area_names (area_id, name, lang, kind, share_of_area, share_of_name) select area_id, name, lang, kind, share_of_area, share_of_name from json_populate_recordset(null::public.area_names, %L);', json_agg(json_build_object('area_id', area_id, 'name', name, 'lang', lang, 'kind', kind, 'share_of_area', share_of_area, 'share_of_name', share_of_name) order by id)) from public.area_names"
  run_psql -c "select format('insert into public.dataset_meta (key, value) select key, value from json_populate_recordset(null::public.dataset_meta, %L);', json_agg(m order by key)) from public.dataset_meta m"
} > "$work/small.sql"
run_remote "$work/small.sql"
echo "Loaded areas, area names and dataset metadata"

cols="transaction_id, sale_date, area_id, procedure, is_off_plan, property_type, property_sub_type, rooms, bedrooms, has_parking, size_sqm, price_aed, price_per_sqm"
step=6600
for ((offset = 0; offset < total; offset += step)); do
  run_psql -c "select format('insert into public.sales ($cols) select $cols from json_populate_recordset(null::public.sales, %L);', json_agg(s)) from (select * from public.sales order by transaction_id offset $offset limit $step) s" > "$work/sales.sql"
  run_remote "$work/sales.sql"
  echo "Loaded $(( offset + step < total ? offset + step : total )) of ${total} sales"
done

echo "analyze public.areas, public.area_names, public.sales, public.dataset_meta;" > "$work/analyze.sql"
run_remote "$work/analyze.sql"
npx supabase db query --remote --read-only -o json "select (select count(*) from public.sales) as sales, (select count(*) from public.areas) as areas, (select count(*) from public.area_names) as area_names, pg_size_pretty(pg_database_size(current_database())) as database_size" 2>&1 | grep -E '"(sales|areas|area_names|database_size)"'
