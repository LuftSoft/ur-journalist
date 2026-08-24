-- Phase 4 / Direction C — public API, Task 6.
--
-- "A client that retries on timeout must not be billed twice for one
-- article — and with 60s jobs, timeouts and retries are the normal case,
-- not the edge case" (docs/growth-directions.md, API surface rules). This
-- table is what makes a retried POST /v1/outlines or POST /v1/articles
-- return the *original* response instead of running generation (or
-- queueing a second job) again.
--
-- `status` starts as 'in_progress' the moment a caller-supplied
-- Idempotency-Key is first seen, before the handler has run at all — see
-- lib/idempotency.ts. That's what lets a genuinely concurrent retry (the
-- caller times out and fires a second request while the first is still
-- in flight) get told to back off (409) instead of racing the first
-- request and running generation twice, which a naive "check the table,
-- then act" flow would allow.
--
-- Same "no grant to `authenticated` at all" shape as jobs/api_keys — this is
-- server-side bookkeeping for the public API, never queried as the signed-in
-- browser user.

create table if not exists public.idempotency_keys (
  id               uuid primary key default gen_random_uuid(),
  -- Scoped to the API key, not the user — two keys belonging to the same
  -- user are two independent callers as far as retry semantics go, and
  -- scoping to the key is what lib/rate-limit.ts's per-key quota already
  -- does for the same reason.
  key_id           uuid not null references public.api_keys (id) on delete cascade,
  -- 'POST /v1/outlines' | 'POST /v1/articles' — a literal, not a foreign
  -- key, same "text check, not enum" reasoning jobs.type uses: one more
  -- public route is a migration away, not a schema change away.
  endpoint         text not null,
  idempotency_key  text not null,
  -- sha256 of the raw request body. Lets a *reused* key with a *different*
  -- body be rejected (422) instead of silently replaying the wrong
  -- response — an idempotency key is a promise about one specific request,
  -- not a free-floating dedupe token.
  request_hash     text not null,
  status           text not null default 'in_progress'
                     check (status in ('in_progress', 'completed')),
  -- Populated by finishIdempotent() once the handler produces a response.
  -- Null while status = 'in_progress'.
  response_status  int,
  response_body    jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- The constraint lib/idempotency.ts's INSERT relies on to detect "this key
-- was already used for this endpoint" via a 23505 unique-violation, rather
-- than a check-then-insert race.
create unique index if not exists idempotency_keys_unique
  on public.idempotency_keys (key_id, endpoint, idempotency_key);

alter table public.idempotency_keys enable row level security;

grant select, insert, update, delete on public.idempotency_keys to service_role;

drop trigger if exists idempotency_keys_touch_updated_at on public.idempotency_keys;
create trigger idempotency_keys_touch_updated_at
  before update on public.idempotency_keys
  for each row execute function public.touch_updated_at();

-- No TTL/cleanup job yet — rows accumulate forever. Stripe's own idempotency
-- keys expire after 24h; the equivalent here would be a scheduled delete of
-- rows past that age. Left as an open item (see ROADMAP.md) rather than
-- built speculatively: this table has no caller-facing read path, so a
-- cleanup job is free to add later without touching route code.
