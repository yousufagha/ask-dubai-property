#!/usr/bin/env bash
# Load the full cleaned dataset into the local Supabase database.
#
# Replaces everything in areas, area_names, sales and dataset_meta, including the 2,000-sale seed.
# Needs data/clean/*.csv from notebooks/01_prepare_data.ipynb and a running local stack
# (npm run db:start). Local only: it talks to the Docker container, never a hosted project.
set -euo pipefail
cd "$(dirname "$0")/.."

project_id=$(sed -nE 's/^ *"project_id": *"([^"]+)".*/\1/p' supabase/config.jsonc | head -1)
container="supabase_db_${project_id}"
run_psql() { docker exec -i "$container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }

for table in areas area_names sales dataset_meta; do
  if [[ ! -f "data/clean/${table}.csv" ]]; then
    echo "Missing data/clean/${table}.csv. Run notebooks/01_prepare_data.ipynb first." >&2
    exit 1
  fi
done

run_psql -c "truncate public.sales, public.area_names, public.dataset_meta, public.areas restart identity"
run_psql -c "\copy public.areas (id, name_en, name_ar, sales_count) from stdin with (format csv, header true)" \
  < data/clean/areas.csv
run_psql -c "\copy public.area_names (area_id, name, lang, kind, share_of_area, share_of_name) from stdin with (format csv, header true)" \
  < data/clean/area_names.csv
run_psql -c "\copy public.sales (transaction_id, sale_date, area_id, procedure, is_off_plan, property_type, property_sub_type, rooms, bedrooms, has_parking, size_sqm, price_aed, price_per_sqm) from stdin with (format csv, header true)" \
  < data/clean/sales.csv
run_psql -c "\copy public.dataset_meta (key, value) from stdin with (format csv, header true)" \
  < data/clean/dataset_meta.csv
run_psql -c "analyze public.areas, public.area_names, public.sales, public.dataset_meta"
run_psql -A -t -c "select format('Loaded %s sales, %s areas, %s area names', (select count(*) from public.sales), (select count(*) from public.areas), (select count(*) from public.area_names))"
