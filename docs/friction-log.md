# Supabase docs friction log

Gaps hit while building, each a candidate for a docs PR. Note the page, what was missing, and
what would have helped.

| Date | Page | Gap | Would have helped | Raised upstream |
|---|---|---|---|---|
| 10 Dec 2026 | [Running AI Models](https://supabase.com/docs/guides/functions/ai-models) | States that `gte-small` is English only, but gives no route for apps whose users search in another language (Arabic here). | A short note pointing non-English apps to hybrid search (`pg_trgm` plus full-text search with a language config) or to an external multilingual embedding model. | Issue [supabase/supabase#55008](https://github.com/supabase/supabase/issues/55008) and PR [supabase/supabase#55009](https://github.com/supabase/supabase/pull/55009), opened 10 Dec 2026. The PR proposes full-text search with the language's configuration, and PGroonga for languages Postgres has no configuration for. Hybrid search and outside models were left out; the issue asks the docs team about models. |
| 10 Dec 2026 | CLI [`supabase db query`](https://supabase.com/docs/reference/cli/supabase-db-query) and the Management API's `POST /v1/projects/{ref}/database/query` | Neither says how big a request can be. Requests of 3 MiB or more get HTTP 413, and the 110 bytes just under that get HTTP 500 "Request body is too large", which reads like a server fault. Found while loading 558,006 rows with `db query --remote -f`. | The limit in both references, a 413 for every oversized request, and a CLI error that names the limit and says to split the file. | Not yet. A bug report with exact byte counts and a one-line repro is drafted for supabase/cli, whose contribution guide asks for an issue before any PR. |
