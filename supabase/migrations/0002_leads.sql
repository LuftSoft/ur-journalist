-- Leads captured by the marketing chat widget.

create table if not exists public.leads (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  context     text,
  source      text not null default 'chat-widget',
  created_at  timestamptz not null default now()
);

create index if not exists leads_created_idx on public.leads (created_at desc);

-- RLS on, and deliberately **no policies at all**.
--
-- With RLS enabled and no policy granting access, the anon and authenticated
-- roles can neither read nor write this table. Only the service role — which
-- bypasses RLS and lives solely on the server — can insert. That is what stops
-- a visitor from enumerating everyone else's email address, which is exactly
-- what a `for insert` policy on a public table would eventually allow.
alter table public.leads enable row level security;

-- Only the server. No grant to anon or authenticated, so the table is
-- unreachable from the browser at the privilege layer as well as the policy
-- layer — belt and braces on a table full of other people's email addresses.
grant select, insert on public.leads to service_role;
