-- Phase 4 / Direction B1 — brand voice.
--
-- One row per saved style profile. Scoped to `user_id`, not `workspace_id`:
-- team workspaces (Direction B2) haven't been built, and bolting a
-- `workspace_id` column onto a table that predates workspaces would just be
-- the nullable-column migration dance from B2's own plan, done early for no
-- reason. When workspaces land, this table gets the same three-step migration
-- `documents` will.
--
-- Same three gotchas as 0001_documents.sql apply here and are not repeated in
-- comments below: explicit grants (Supabase's default privileges don't reach
-- tables created by `postgres`), RLS as the real authorization layer since the
-- browser talks to Postgres directly with the anon key, and `anon` getting no
-- grant at all because every policy tests `auth.uid()`.

create table if not exists public.brand_voices (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  name        text not null default '',
  -- Structured profile (BrandVoiceProfileSchema in lib/ai/schemas.ts):
  -- sentence length, person, formality, vocabulary, banned words, structural
  -- habits, example openings. jsonb the same way documents.brief is — the
  -- table guarantees valid JSON, not the shape; lib/brand-voice/store.ts
  -- normalizes on read the same way lib/store/normalize.ts does for drafts.
  profile     jsonb not null default '{}'::jsonb
);

create index if not exists brand_voices_user_updated_idx
  on public.brand_voices (user_id, updated_at desc);

alter table public.brand_voices enable row level security;

grant select, insert, update, delete on public.brand_voices to authenticated;
grant select, insert, update, delete on public.brand_voices to service_role;

drop policy if exists "brand voices are readable by their owner" on public.brand_voices;
create policy "brand voices are readable by their owner"
  on public.brand_voices for select
  using (auth.uid() = user_id);

drop policy if exists "brand voices are insertable by their owner" on public.brand_voices;
create policy "brand voices are insertable by their owner"
  on public.brand_voices for insert
  with check (auth.uid() = user_id);

drop policy if exists "brand voices are updatable by their owner" on public.brand_voices;
create policy "brand voices are updatable by their owner"
  on public.brand_voices for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "brand voices are deletable by their owner" on public.brand_voices;
create policy "brand voices are deletable by their owner"
  on public.brand_voices for delete
  using (auth.uid() = user_id);

-- Reuses the trigger function 0001_documents.sql created; it's generic.
drop trigger if exists brand_voices_touch_updated_at on public.brand_voices;
create trigger brand_voices_touch_updated_at
  before update on public.brand_voices
  for each row execute function public.touch_updated_at();
