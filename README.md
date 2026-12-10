# Ask Dubai Property

Questions about Dubai home sales, answered in Postgres from the Dubai Land Department's open
transaction data. Built on Supabase: SQL functions called through the Data API, English and
Arabic area search with `pg_trgm` and full-text search, row level security, and pgTAP tests
that run in CI. The page opens with four charts of what the data shows, each headed by a
sentence written from the rows that came back, and each with its query and data one click
away. Below them you build your own question by filling in the blanks of a sentence, then get
the answer, a table, and the exact `supabase.rpc` call it made.

**Try it:** https://yousufagha.github.io/ask-dubai-property/

The page is static files on GitHub Pages, and the data sits in a free Supabase project. Both
cost nothing, and the steps below show how to run your own copy.

## The data

558,006 residential sales registered between 2 Jan 2023 and 8 Dec 2026, across 125 DLD areas.
Only market sales are kept (Sell, Sell - Pre registration and Delayed Sell), for units and
villas, at AED 100,000 or more, 15 sqm or more, and between AED 1,000 and AED 200,000 per sqm.

Answers are given per DLD area. People say "Dubai Marina" or "JVC", while DLD records sales
under official area names such as Marsa Dubai or Al Barsha South Fourth, so the app maps
everyday names to their DLD area and says when a name covers only part of it. Dubai Marina, for
example, accounts for about 54% of the sales in Marsa Dubai.

## Run it locally

You need Docker (OrbStack works) and Node.js 24.

```bash
npm ci
npm run db:start
npm test
```

`db:start` starts Postgres, applies the migrations in `supabase/migrations` and loads a
2,000-sale sample from `supabase/seed.sql`. `npm test` runs the pgTAP tests.

Then start the question builder. `npx supabase status` prints the local API URL and the
publishable key; put them in `web/.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<the publishable key from npx supabase status>
```

```bash
cd web
npm ci
npm run dev
```

The page is at http://localhost:3000. `npm test` in `web` runs its unit tests.

To work with the full dataset, download the CSV files from the
[data.dubai page](https://data.dubai/en/l/470061), run `notebooks/01_prepare_data.ipynb` with
`DLD_RAW_DIR` pointing at them, then run `./scripts/load_full_data.sh`.

## Host your own copy for free

The page calls Supabase straight from the browser, so it builds to plain static files. GitHub
Pages serves those, and a free Supabase project holds the data. This is how the live copy runs.

1. Fork this repo. Free GitHub accounts publish Pages only from public repos, and a fork of a
   public repo is public.
2. Load the full dataset locally, as above.
3. Create a Supabase project and put the schema in it. A new Supabase account has no
   organisation, so `orgs create` makes one and prints its id. `projects create` asks you to
   choose a database password; keep it in your password manager. None of the steps here need it.

   ```bash
   npx supabase login
   npx supabase orgs create "<your name>"
   npx supabase projects create ask-dubai-property --org-id <your org id> --region ap-south-1
   npx supabase link --project-ref <your project ref>
   npx supabase db push --remote
   ```

   In Supabase CLI 3.5, `db push` targets the local database unless you pass `--remote`.
4. Copy the data across. The script asks once, then sends the data through the CLI in pieces,
   so it needs no database password either.

   ```bash
   ./scripts/load_hosted_data.sh
   ```

   The data takes 106 MB of the free plan's 500 MB.

5. Give the Pages build your project's URL and publishable key, as repository variables:

   ```bash
   gh variable set SUPABASE_URL --body "https://<your project ref>.supabase.co"
   gh variable set SUPABASE_PUBLISHABLE_KEY --body "<your publishable key>"
   ```

   `npx supabase projects api-keys --project-ref <your project ref>` lists the keys. Use the one
   that starts `sb_publishable_`. It ends up in the page's JavaScript, which is safe because row
   level security lets it read and nothing else. Never use the secret key here.
6. In the repo's Settings, under Pages, set the source to "GitHub Actions". Then run the
   "Deploy to GitHub Pages" workflow from the Actions tab, or push to `main`. If the Actions tab
   asks you to enable workflows in your fork, do that first. The site appears
   at `https://<your GitHub username>.github.io/ask-dubai-property/`.

Free Supabase projects pause after a week without database activity, and a paused project
stays down until you restore it from the dashboard
([Supabase docs](https://supabase.com/docs/guides/platform/free-project-pausing)).
`.github/workflows/keep-alive.yml` makes one small request a day to prevent that. GitHub
starts scheduled workflows switched off in a fork, and turns them off in a public repo after
60 days with no activity
([GitHub docs](https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/disabling-and-enabling-a-workflow)),
so turn it on from the Actions tab:

```bash
gh workflow enable keep-alive.yml
```

## How the numbers are checked

The 41 tests in `supabase/tests/database` cover row level security, date windows, filters,
ranking, period comparisons and area search. They run on every pull request. A deliberately
planted off-by-one in the date filter fails 6 of them.

The unit tests in `web/lib` build each of the 20 test questions through the same period
presets the page uses. Each one must produce the SQL call that was checked by hand, and its
answer sentence must quote the figures from the pandas results and say what the question's
trap needs: a partial year ends on 8 Dec 2026, "this year against last year" uses the same
dates in both years, and Arabian Ranches 3 is only 10% of the DLD area it sits in.

`notebooks/02_check_numbers.ipynb` rebuilds the answers to 20 test questions from the raw CSV
files in pandas, independently of the SQL. All 20 match.

`docs/data-validation.md` compares the raw files with totals DLD has published for 2025 and
2026. They agree to within about 2 to 4%.

## What I found along the way

Vector search did not help with area names. On 40 test inputs, exact, trigram and full-text
matching found the right area 37 times. The three misses (JVC, JVT and DSO) returned no match
at all. Adding Supabase's built-in `gte-small` embeddings gave the same score but three
confident wrong answers: "JVC" came back as Marsa Dubai, the area that holds Dubai Marina. The
app therefore uses text search only. See `notebooks/03_area_matching.ipynb`.

A suggestion box needs more than whole names, so `search_areas` adds a short list of
abbreviations (JVC, JVT, DSO, DIFC) and matching on the first letters of a name, then falls
back to the text search above for typos. On the same 40 inputs it lists the right area for all
40, first for 39. The exception is "palm", which lists Palm Deira, the busier area, above Palm
Jumeirah. See `notebooks/04_search_areas.ipynb`.

`gte-small` is English only, and the docs don't say what to do for other languages. That gap is
logged in `docs/friction-log.md`.

The app uses no paid AI model. Questions are put together in a guided form instead of being
parsed from free text, so every figure comes straight from SQL and the app can show the exact
call it made.

Hosting it taught me six things.

- Next.js 16 can't build a static export with Cache Components or Partial Prefetching turned
  on, so both are off in `web/next.config.ts`. Nothing here used them.
- `supabase db query --remote` runs SQL on the hosted project with just your CLI login, but
  each request has to stay under 3 MiB. Above that it returns HTTP 413, and in the last 110
  bytes below it, HTTP 500 with "Request body is too large". `load_hosted_data.sh` sends the
  558,006 sales 6,600 at a time, which keeps the largest request under 2 MB.
- With the publishable key, an insert into `sales` comes back 401 from row level security, and
  a delete on `areas` matches no rows. That's the check that matters before a key goes into
  public JavaScript.
- The live charts first failed with "canceling statement due to statement timeout". The `anon`
  role has a 3 s statement timeout, and the page sent seven calls at once to the free plan's
  small shared CPU, where the slowest took 2.4 to 2.9 s. The charts now send two calls at a time
  and try a timed-out call once more (`web/lib/limit.ts`). In five loads against the hosted
  project, every chart drew.
- That slowest call was slow for a reason worth knowing. Postgres never inlines a function that
  has a SET clause, and the security advisor rightly wants `set search_path` on every function.
  So the shared filter, `filtered_sales()`, ran as a separate step that wrote every matching row
  to a temp file. On the hosted project, the same query took 1.2 s through the function and
  0.8 s with the filter written in, so migration `20261210000005` writes it into each query
  function, and pgTAP tests check each copy. Inside a function the planner can't see the
  arguments, so `area_summary` also grouped before it joined: joined first, the planner guessed
  9 matching sales and compared every sale with every area.
- Even then, a burst of my own test traffic made every call time out for about 15 seconds,
  including calls that normally take 0.4 s. I didn't observe the cause directly. Postgres's own
  counters showed one load of the page writing 31 MiB of temp files on the hosted project,
  because the free plan gives each sort about 2 MB of `work_mem` and the medians sorted hundreds
  of thousands of sales. Supabase's docs say the free plan's disk can burst to 261 MB/s but has
  a 5 MB/s baseline once the burst budget is spent, which would explain a stall like that.
  Migration `20261210000006` takes the medians one quarter or one area at a time, each reading
  a covering index, so the page's chart calls now write no temp files and run 26% to 52% faster
  locally.

## Layout

| Path | What it holds |
|---|---|
| `web` | The Next.js page: insight charts, question builder and their unit tests |
| `supabase/migrations` | Schema, row level security, the query functions and area search |
| `supabase/tests/database` | pgTAP tests |
| `supabase/seed.sql` | 2,000-sale sample, generated by `scripts/build_seed.py` |
| `notebooks` | Data preparation, the pandas check and the area-matching experiment |
| `scripts` | The seed builder, and the local and hosted data loads |
| `.github/workflows` | Database and web checks, the Pages deploy and the daily keep-alive |
| `eval` | Test questions, expected answers and area-matching results |
| `docs` | Data validation and the docs friction log |

## Contributing

Changes go through pull requests against `main`, and the database and web checks must pass
before a merge.

## Licence

Code: MIT, see `LICENSE`.

Data: contains data from the Dubai Land Department, published on data.dubai under the Dubai
Open Data Licence. This project is not affiliated with or endorsed by the Dubai Land Department
or the Government of Dubai. See `data/DATA_LICENCE.md`.
