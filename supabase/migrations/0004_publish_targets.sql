-- Phase 4 / Direction A — CMS publishing.
--
-- One row per connected CMS site (WordPress, Ghost, ...). This table holds a
-- credential that gives write access to someone's live website, so it gets a
-- stricter rule than every other table in this app: RLS on, and **no grant to
-- `authenticated` at all** — the same "no policy" pattern 0002_leads.sql uses
-- for email addresses, extended one layer further here.
--
-- documents and brand_voices let the signed-in browser talk to Postgres
-- directly (RLS enforces "your own rows"), because the anon key is safe to
-- hand a browser that can only ever see its own data anyway. This table can't
-- use that shape: the secret is encrypted with a server-only key
-- (CREDENTIALS_ENCRYPTION_KEY, see lib/publish/crypto.ts) before it is ever
-- written, so the browser could not produce a valid row even if it had insert
-- access. Every read and write goes through lib/publish/store.ts using the
-- service role client, filtering `user_id` explicitly in application code —
-- the same shape lib/quota.ts already uses for generation_events, and for the
-- same reason: the service role bypasses RLS, so the row-ownership check has
-- to happen in the query, not be assumed from the policy.

create table if not exists public.publish_targets (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  provider           text not null check (provider in ('wordpress', 'ghost')),
  -- User-facing label ("Client X's blog"), not a credential.
  name               text not null default '',
  site_url           text not null,
  -- WordPress: the application-password username. Ghost's admin API key is
  -- self-contained (id:secret), so this stays '' there.
  username           text not null default '',
  -- iv (12 bytes) + GCM auth tag (16 bytes) + ciphertext, concatenated and
  -- base64-encoded by lib/publish/crypto.ts. Never the plaintext application
  -- password / admin API key.
  secret_ciphertext  text not null,
  last_verified_at   timestamptz,
  last_verify_error  text
);

create index if not exists publish_targets_user_updated_idx
  on public.publish_targets (user_id, updated_at desc);

alter table public.publish_targets enable row level security;

-- Only the server. No grant to anon or authenticated — belt and braces on a
-- table that, unlike leads, holds write access to someone else's website
-- rather than just an email address.
grant select, insert, update, delete on public.publish_targets to service_role;

-- Reuses the trigger function 0001_documents.sql created; it's generic.
drop trigger if exists publish_targets_touch_updated_at on public.publish_targets;
create trigger publish_targets_touch_updated_at
  before update on public.publish_targets
  for each row execute function public.touch_updated_at();
