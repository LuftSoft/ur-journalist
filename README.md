# AI Blog Writer

An AI writing tool that plans before it writes: you describe a topic, approve a
streamed outline, and the article is written section by section against the
outline you approved. Any single section can be rewritten without touching the
rest.

Built as a public demo — free to try, no signup — so the architecture is shaped
around a public unauthenticated endpoint that spends real money.

## Setup

```bash
pnpm install
cp .env.example .env.local   # then fill in one API key
pnpm dev
```

Set **one** of `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` and point `AI_PROVIDER` at
the matching provider. Without a key the UI still runs and every generation
returns a clear "missing API key" message rather than failing silently.

Open http://localhost:5678. If you use a different host (`127.0.0.1`, a LAN IP
for phone testing), add it to `allowedDevOrigins` in `next.config.ts` — Next dev
blocks its chunks cross-origin, and the symptom is a page that renders but never
hydrates.

## How it fits together

| Path | Role |
|---|---|
| `lib/ai/provider.ts` | The only file that names a model provider. Two tiers: `fast` for outline/SEO, `quality` for prose. |
| `lib/ai/prompts.ts` | System prompts, VI + EN. The house style rules are where most of the output quality lives. |
| `lib/ai/schemas.ts` | Zod schemas, shared by the client form, the route validation, and the model's structured output. |
| `lib/guard.ts` | Kill switch → rate limit → body validation. Every generation route starts here. |
| `lib/store/` | `DraftStore` interface with two implementations: localStorage (anonymous) and Supabase (signed in). `useDraftStore()` picks. |
| `lib/quota.ts` | Per-user daily quota for signed-in visitors; falls back to the IP limit otherwise. |
| `proxy.ts` | Refreshes the Supabase session cookie. Next 16's name for what used to be `middleware.ts`. |
| `app/page.tsx` | Marketing landing. Static, no Supabase, all animation in CSS. |
| `app/app/` | The tool. `SessionProvider` is scoped to this layout so Supabase never ships to the landing. |
| `lib/chat/knowledge.ts` | Everything the chat widget may assert. **Update it whenever `/app` behaviour changes** — it will state whatever this says with confidence. |
| `scripts/measure-js.mjs` | Sums the JS a route pulls, so the performance budget is measured rather than assumed. |
| `app/api/*/route.ts` | `streamObject` for the outline, `streamText` for prose, `generateObject` for SEO. |
| `components/generator/Studio.tsx` | Owns the flow state and wires the three streams together. |

## Cost and abuse control

This is a public endpoint with no auth, so:

- **`AI_KILL_SWITCH=true`** disables all generation with one env edit, no redeploy.
- **Rate limit** of `RATE_LIMIT_PER_DAY` per IP. Backed by Upstash Redis when
  configured; otherwise an in-memory counter that only holds within one
  serverless instance — a speed bump, not a limit. **Configure Upstash before
  putting this in front of traffic.**
- **Hard token caps** per call type in `TOKEN_CAPS`.
- **Tight input caps** (topic ≤ 200 chars, ≤ 10 keywords) enforced by the same
  Zod schema on both sides. Long pasted text is a cost and prompt-injection
  vector, not a use case.
- Outline and SEO run on the cheap tier. On a free public tool that split is the
  difference between a $40 and a $250 monthly bill.
- **The marketing chat widget has its own budget**: `CHAT_KILL_SWITCH`,
  `RATE_LIMIT_CHAT_PER_DAY`, and a separate rate-limit namespace. Chat turns are
  much cheaper to spam than articles, so it must not share the article quota —
  and it must be shutdownable without taking the product demo down with it.

## Switching providers

Set `AI_PROVIDER=anthropic` (with `ANTHROPIC_API_KEY`) and restart. Model IDs per
tier live in `MODELS` in `lib/ai/provider.ts` and are the only thing to change.

Worth actually testing both: Vietnamese output quality differs noticeably between
providers, which is the concrete reason this indirection exists.

## Accounts and saved drafts (optional)

Supabase is optional. With the three `*_SUPABASE_*` vars blank the app runs
fully anonymous — drafts in localStorage, IP rate limiting, no sign-in UI. That
is a supported configuration, not a degraded one: it is what an anonymous
visitor gets on the live demo.

To enable accounts:

1. Create a Supabase project.
2. Run `supabase/migrations/0001_documents.sql` in the SQL editor. It creates
   `documents` and `generation_events` with row level security. **RLS is the
   authorization layer here** — the browser talks to Postgres directly with the
   anon key, so a wrong policy means any visitor can read every draft.
3. Put the project URL and anon key in `NEXT_PUBLIC_SUPABASE_URL` /
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and the service role key in
   `SUPABASE_SERVICE_ROLE_KEY` (server-only — never prefix it `NEXT_PUBLIC_`).
4. In Supabase → Authentication → URL Configuration, add
   `<your-origin>/auth/callback` as a redirect URL. For Google sign-in, also
   enable the Google provider there.

### Running it locally instead

`supabase/config.toml` is checked in, so the whole stack runs on your machine —
no cloud project, and magic-link emails land in a local inbox rather than a real
one. Needs Docker.

```bash
npx supabase start          # prints the API URL, anon key and service role key
node scripts/verify-rls.mjs # asserts the RLS policies actually hold
```

Put the three printed values in `.env.local`. Magic-link emails are caught at
<http://127.0.0.1:54324> — open the link there to complete sign-in. Stop with
`npx supabase stop`.

`scripts/verify-rls.mjs` is the part worth keeping: it creates two real users
and checks that neither can read, update or delete the other's documents, and
that a signed-in client cannot insert its own `generation_events` row. Reading
the SQL is not evidence the policies work.

What changes once it is configured: a sign-in control appears, drafts save to
the account instead of the browser, and signed-in users get
`RATE_LIMIT_PER_DAY_SIGNED_IN` generations a day instead of the anonymous
`RATE_LIMIT_PER_DAY`.

A draft open at the moment you sign in is carried over to the account, since
signing in is usually something people do *because* they just wrote something
worth keeping. Older localStorage drafts are not migrated.

## Deploying

Vercel, with the env vars from `.env.example`. Routes declare
`maxDuration = 60`, which fits the Hobby limit. Streaming starts immediately, so
the limit applies to total generation time, not time-to-first-token.
