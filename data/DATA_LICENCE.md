# Data licence

`data/clean/fixture_sales.csv` is a 2,000-row sample adapted from the Dubai Land Department
**Real Estate Transactions** open dataset, published on data.dubai:
https://data.dubai/en/l/470061

`supabase/seed.sql` holds the same sample plus the DLD area names and the master project names
derived from that dataset.

It is shared under the same **Dubai Open Data Licence** as the original, as clause 3.3 of that
licence requires for adapted material. The licence is linked from the data.dubai terms and
conditions (checked 10 Dec 2026).

Changes from the original: filtered to residential market sales since 1 Jan 2023, reduced to
area-level columns, renamed and type-cast. See `notebooks/01_prepare_data.ipynb`.

This project is not affiliated with, or endorsed by, the Dubai Land Department or the
Government of Dubai. The data is provided "as is"; check figures against the source before
relying on them.

The full dataset is not stored in this repository. Download it from the link above and run the
notebook to rebuild the clean files.
