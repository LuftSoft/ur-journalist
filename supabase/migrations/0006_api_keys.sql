-- Phase 4 / Direction C — public API, Task 1.
--
-- One row per issued key. Scoped to `user_id`, not `workspace_id`, for the
-- same reason 0003_brand_voices.sql gives: team workspaces (Direction B2)
-- haven't been built, and bolting a `workspace_id` column onto a table that
-- predates workspaces would just repeat B2's own nullable-then-backfill
-- migration dance early for no reason. When workspaces land, this table
-- gets the same three-step migration `documents` will.
--
-- Same shape as publish_targets, and for the same reason: **no grant to
-- `authenticated` at all**, not just no policy. `key_hash` is the point of
-- this table — a client that could select its own rows would still only see
-- a hash, but there's no reason to expose even that, and creating a key
-- requires server-side generation anyway (the plaintext secret is shown
-- exactly once, at creation, and never stored). Every read and write goes
-- through lib/api-keys/store.ts on the service-role client, filtering
-- `user_id` explicitly in code — see that file's own comment.

create table if not exists public.api_keys (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  created_at    timestamptz not null default now(),
  name          text not null default '',
  -- First few characters of the full key, stored in the clear so a key can
  -- be identified in a list or in logs without exposing anything usable —
  -- e.g. "blw_live_a1b2c3d4". The rest exists only as key_hash below.
  prefix        text not null,
  -- SHA-256 of the full key. One-way by design: unlike publish_targets'
  -- encrypted (reversible) credentials, this app never needs the plaintext
  -- key again after issuing it — only to check whether a presented key
  -- matches, which a hash comparison already answers.
  key_hash      text not null,
  last_used_at  timestamptz,
  -- A timestamp, not a delete: revoking a key must not erase the usage
  -- history attached to it, and "when was this revoked" is itself useful
  -- for someone reviewing what a leaked key could have done and until when.
  revoked_at    timestamptz
);

-- The auth path looks up by hash across all users (it doesn't know the user
-- yet — that's what resolving the key produces), so this is the one index
-- that has to exist for every request, not just for a dashboard list.
create unique index if not exists api_keys_key_hash_idx
  on public.api_keys (key_hash);

create index if not exists api_keys_user_created_idx
  on public.api_keys (user_id, created_at desc);

alter table public.api_keys enable row level security;

grant select, insert, update, delete on public.api_keys to service_role;
