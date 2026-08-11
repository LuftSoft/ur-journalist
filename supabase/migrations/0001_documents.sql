-- AI Blog Writer — Phase 2 schema.
--
-- Two tables:
--   documents         — saved drafts, one row per article
--   generation_events — one row per model call, used for the per-user quota
--
-- Both are locked down with row level security. The browser talks to Postgres
-- directly with the anon key, so RLS *is* the authorization layer here: get a
-- policy wrong and any visitor can read every draft.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- documents

create table if not exists public.documents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  brief       jsonb not null default '{}'::jsonb,
  outline     jsonb,
  article     text not null default '',
  seo         jsonb
);

-- The draft list is always "mine, newest first".
create index if not exists documents_user_updated_idx
  on public.documents (user_id, updated_at desc);

alter table public.documents enable row level security;

-- Table privileges are a separate gate in front of RLS, and they are NOT
-- granted automatically: the default privileges Supabase ships for `public`
-- belong to the `supabase_admin` role, so they do not apply to tables created
-- by `postgres` — which is what runs migrations and the SQL editor. Without
-- these grants every request fails with "permission denied for table
-- documents" before a single policy is consulted.
--
-- `anon` is deliberately left out. Every policy here tests auth.uid(), which is
-- null for anonymous requests, so anon could never read a row anyway — and not
-- granting is a stronger statement than granting and relying on a policy.
grant select, insert, update, delete on public.documents to authenticated;
grant select, insert, update, delete on public.documents to service_role;

drop policy if exists "documents are readable by their owner" on public.documents;
create policy "documents are readable by their owner"
  on public.documents for select
  using (auth.uid() = user_id);

drop policy if exists "documents are insertable by their owner" on public.documents;
create policy "documents are insertable by their owner"
  on public.documents for insert
  with check (auth.uid() = user_id);

drop policy if exists "documents are updatable by their owner" on public.documents;
create policy "documents are updatable by their owner"
  on public.documents for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "documents are deletable by their owner" on public.documents;
create policy "documents are deletable by their owner"
  on public.documents for delete
  using (auth.uid() = user_id);

-- Keep updated_at honest regardless of what the client sends.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists documents_touch_updated_at on public.documents;
create trigger documents_touch_updated_at
  before update on public.documents
  for each row execute function public.touch_updated_at();

-- -------------------------------------------------------- generation_events

create table if not exists public.generation_events (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null,
  created_at  timestamptz not null default now()
);

-- Supports the "how many calls in the last 24h" count.
create index if not exists generation_events_user_created_idx
  on public.generation_events (user_id, created_at desc);

alter table public.generation_events enable row level security;

-- Read-only for the signed-in user, full access for the server. Note the
-- asymmetry: `authenticated` gets no insert grant at all, which is the same
-- statement the missing insert policy makes, enforced one layer earlier.
grant select on public.generation_events to authenticated;
grant select, insert on public.generation_events to service_role;

-- Readable by the owner so the UI can show remaining quota. Deliberately no
-- insert/update/delete policy: only the server, using the service role key,
-- records usage. A client that could insert its own rows could also choose not
-- to, which would make the quota meaningless.
drop policy if exists "usage is readable by its owner" on public.generation_events;
create policy "usage is readable by its owner"
  on public.generation_events for select
  using (auth.uid() = user_id);

-- Counting usage is done server-side with the service role key, which bypasses
-- RLS — so no SECURITY DEFINER helper is needed. An earlier draft of this file
-- had one taking an arbitrary p_user_id, which would have let any caller count
-- any other user's usage.
