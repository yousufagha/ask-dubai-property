# Supabase docs friction log

Gaps hit while building, each a candidate for a docs PR. Note the page, what was missing, and
what would have helped.

| Date | Page | Gap | Would have helped |
|---|---|---|---|
| 10 Dec 2026 | [Running AI Models](https://supabase.com/docs/guides/functions/ai-models) | States that `gte-small` is English only, but gives no route for apps whose users search in another language (Arabic here). | A short note pointing non-English apps to hybrid search (`pg_trgm` plus full-text search with a language config) or to an external multilingual embedding model. |
