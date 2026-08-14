-- Phase 4 / Direction A — the other half of Task 4 (republish handling).
--
-- lib/publish/wordpress.ts's publish() already turns a stored remoteId into
-- an update (`POST /wp-json/wp/v2/posts/:id`) instead of a create, but until
-- now the client had nowhere to persist the remoteId a successful publish
-- returns — every click created a new WordPress post. This column is that
-- storage.
--
-- Keyed by publish_target_id rather than a single remote_id column: a draft
-- can be published to more than one connected site (two WordPress sites, or
-- WordPress and Ghost later), and each needs its own remote id and url.
-- jsonb the same way brief/outline/seo already are on this table — the
-- column guarantees valid JSON, not the shape; lib/store/normalize.ts repairs
-- it on read the same way it does for those.

alter table public.documents
  add column if not exists publications jsonb not null default '{}'::jsonb;

comment on column public.documents.publications is
  'Keyed by publish_target_id. Each value: { remoteId, url, mode, publishedAt }.';
