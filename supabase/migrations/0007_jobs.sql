-- Phase 4 / Direction C — public API, Task 3.
--
-- One row per async generation job, queued through Upstash QStash because an
-- article takes 30-60s — too slow for a synchronous public API response, and
-- past Vercel Hobby's 60s function cap on some plans. `docs/growth-directions.md`
-- calls this the decision that "shapes everything" for this direction.
--
-- Same "no grant to `authenticated` at all" shape as api_keys/publish_targets,
-- for the same reason: a job's `brief`/`outline` can carry a pasted brand-voice
-- sample or other content the caller doesn't need a second party reading, and
-- there's no browser-side reason for a signed-in session to read this table
-- directly — the public API is authenticated by bearer key, not by cookie
-- session, so nothing in this app ever queries `jobs` as the signed-in user.
-- Every read and write goes through lib/jobs/store.ts on the service-role
-- client: user-facing methods filter `user_id` explicitly in code (the
-- lib/publish/store.ts shape), and the QStash consumer route updates a job by
-- `id` alone — see that file's own comment for why that one exception is safe.

create table if not exists public.jobs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  -- The API key that created this job. Not itself a quota mechanism (quota is
  -- checked once, at creation, by apiKeyGuard) — kept for accounting and so a
  -- revoked key's in-flight jobs are traceable back to it.
  key_id         uuid not null references public.api_keys (id) on delete cascade,
  -- One value today; a text check (not an enum) because the AI SDK / provider
  -- churn already seen elsewhere in this codebase (Next 15→16, AI SDK v5→v7)
  -- makes an enum the more expensive thing to migrate later.
  type           text not null default 'article' check (type in ('article')),
  status         text not null default 'queued'
                   check (status in ('queued', 'processing', 'completed', 'failed')),
  -- Brief + outline are exactly ArticleRequestSchema's shape (lib/ai/schemas.ts)
  -- — stored so the QStash consumer, which runs as a separate request with no
  -- access to the original POST body, has what it needs to generate.
  brief          jsonb not null,
  outline        jsonb not null,
  -- Populated on success: { markdown, title, wordCount, readingTimeMinutes }.
  result         jsonb,
  -- Populated on failure, same { code, message } shape apiKeyGuard's own
  -- errors use, so a caller's error handling doesn't need a second shape.
  error          jsonb,
  -- Optional webhook the consumer POSTs the finished job to, so a caller
  -- doesn't have to poll GET /v1/jobs/:id — docs/growth-directions.md calls
  -- this out explicitly ("a webhook callback so callers don't have to poll").
  callback_url   text,
  attempts       int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- GET /v1/jobs/:id looks up by id and confirms ownership; the dashboard-style
-- "my jobs" list this app doesn't have yet would want this too, so it's
-- indexed now rather than added under load later.
create index if not exists jobs_user_created_idx
  on public.jobs (user_id, created_at desc);

-- The QStash consumer polls nothing, but a stuck "processing" row (a consumer
-- invocation that crashed after claiming a job but before finishing it) needs
-- to be findable for any future retry/sweep job — indexed for that, not used
-- by any route yet.
create index if not exists jobs_status_idx
  on public.jobs (status);

alter table public.jobs enable row level security;

-- Only the server. No grant to anon or authenticated — same belt-and-braces
-- reasoning as publish_targets and api_keys.
grant select, insert, update, delete on public.jobs to service_role;

-- Reuses the trigger function 0001_documents.sql created; it's generic.
drop trigger if exists jobs_touch_updated_at on public.jobs;
create trigger jobs_touch_updated_at
  before update on public.jobs
  for each row execute function public.touch_updated_at();
