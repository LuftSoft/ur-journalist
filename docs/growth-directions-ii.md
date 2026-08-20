# Growth directions II

Three more directions, planned at the same depth as `docs/growth-directions.md`: **repurpose**, **scheduled publish**, **usage dashboard**. Unlike that document's A/B/C, these aren't mutually exclusive alternatives to sequence — they're picked up in order because two of them are genuinely free extensions of infrastructure that document's Direction A and C already built, not new products.

Numbered D/E/F to continue that document's lettering rather than collide with it.

---

## D. Repurpose — one article, several channels

"It writes an article" stops there today. A finished draft that could also be a LinkedIn post, an X thread, and an email teaser is the same output doing three jobs instead of one, and it costs one more structured model call.

### The seam

Same shape as the SEO route (`app/api/seo/route.ts`) — a `generateObject` call against the "fast" tier, schema-constrained, no new vendor, no job queue needed. Add to `lib/ai/schemas.ts`:

```ts
export const REPURPOSE_CHANNELS = ["x-thread", "linkedin", "facebook", "email-teaser"] as const;
export type RepurposeChannel = (typeof REPURPOSE_CHANNELS)[number];

export const RepurposeRequestSchema = z.object({
  brief: BriefSchema,
  article: z.string().min(50).max(30_000),
  channels: z.array(z.enum(REPURPOSE_CHANNELS)).min(1).max(REPURPOSE_CHANNELS.length),
});

// One shape per channel, all optional — only the requested ones come back filled.
export const RepurposeResultSchema = z.object({
  xThread: z.array(z.string().max(280)).max(10).optional(),
  linkedin: z.string().max(3000).optional(),
  facebook: z.string().max(2000).optional(),
  emailTeaser: z
    .object({ subject: z.string().max(80), preheader: z.string().max(120), body: z.string().max(600) })
    .optional(),
});
```

### Mechanics

- **One call for every requested channel, not one call per channel.** A user who wants three formats should not pay three round trips and three sets of article-length input tokens for the same source text. `generateObject` against the full `RepurposeResultSchema` with all fields optional, and a system prompt line telling the model to fill only the requested keys, gets this for free.
- **Reuses `brandVoiceContext()`** (`lib/ai/prompts.ts`) exactly like every other generation route already does — the profile a user built once in `BrandVoicePanel` carries through. This is the actual reason this feature is cheap: none of the brand-voice plumbing is new.
- **`x-thread` is an array of already-split tweets**, not one blob the client splits on newlines — length limits differ per platform and asking the model to respect them per-item is more reliable than asking it to respect them inside one string.
- **Not persisted in v1, unlike SEO.** `Draft` (`lib/store/index.ts`) already carries `seo: SeoMeta | null` and autosaves it with everything else, so a user reopening a draft finds their generated meta tags still there. Repurposed copy could get the same treatment — one more `jsonb` column, exactly `0005_document_publications.sql`'s shape (`documents.publications` added the same way) — but regenerating here is cheap (one fast-tier call against text already on screen), so v1 holds it in component state only and accepts that reopening a draft means regenerating it. Add the column once someone actually loses work to a reload, not before.

### UI

`components/generator/RepurposePanel.tsx`, `Panel` from `components/ui/Panel.tsx` (already built, see the Studio UI refinement), sitting next to `SeoPanel` — same step (`step === "article"`), same "only useful once there's a finished article" gating. Checkbox row for the four channels, one "Generate" button, per-channel result cards each with their own copy-to-clipboard (the pattern already exists in `ExportBar`).

### Tasks

| # | Task | Est. |
|---|---|---|
| 1 | Schema + `repurposeSystemPrompt()`/`repurposeUserPrompt()` in `lib/ai/prompts.ts` | 2h |
| 2 | `app/api/repurpose/route.ts` (mirrors `app/api/seo/route.ts`) | 2h |
| 3 | `RepurposePanel.tsx` + wiring into `Studio.tsx` | 4h |
| 4 | Verification against a real model call, all four channels | 2h |

~10h, under 2 days. No schema migration, no new vendor, no dependency on anything else in this document or the other one.

---

## E. Scheduled publish

Write now, go live later — the standard "queue it for 9am" workflow every CMS's own editor already has, extended to the one this app writes into.

**Hard dependency: Direction C, Task 3 (jobs table + Upstash QStash) from `docs/growth-directions.md`.** This is not a suggestion to sequence conveniently — there is no delayed-delivery mechanism in this codebase without it, and standing up QStash twice (once for Direction C, once bespoke for this) would mean maintaining two job-delivery paths for one vendor. Do not start this before that task lands. Once it has, this direction is mostly wiring on top of it, not new infrastructure.

### The seam

```sql
-- New table, same "server-only, no client grant" shape as publish_targets —
-- see 0004_publish_targets.sql's own comment for why: a table that can
-- trigger a write to someone's live website gets the strictest policy in
-- the schema, not the documents/brand_voices one.
create table public.scheduled_publications (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  document_id        uuid not null references public.documents (id) on delete cascade,
  publish_target_id  uuid not null references public.publish_targets (id) on delete cascade,
  -- Snapshot, not a live reference — see "Decisions" below.
  title              text not null,
  markdown           text not null,
  mode               text not null check (mode in ('draft', 'publish')),
  scheduled_for      timestamptz not null,
  status             text not null default 'pending'
                       check (status in ('pending', 'sent', 'failed', 'canceled')),
  qstash_message_id  text,
  error              text,
  created_at         timestamptz not null default now(),
  sent_at            timestamptz
);
```

### Mechanics

1. **Refactor the publish call into a shared helper first.** `app/api/publish/targets/[id]/publish/route.ts` today inlines "look up credentials → get publisher → call `.publish()`". Both this route and the new QStash consumer need to do exactly that, so it becomes `lib/publish/publishDraft(userId, targetId, article, mode, remoteId)` and both callers use it. Skipping this step means the republish-tracking logic (`documents.publications`) gets written twice and drifts, the same failure mode `lib/ai/prompts.ts`'s `briefContext()` was written to avoid for prompts.
2. **On schedule**, the client sends title + markdown + target + mode + a future timestamp. The server snapshots them into the row above and enqueues a QStash message with `delay` set to `scheduled_for - now` (QStash's delayed-delivery, not its cron Schedules feature — this is one-off, not recurring), targeting a new webhook.
3. **The webhook** (`app/api/jobs/scheduled-publish/route.ts`) is called by QStash, not by a signed-in browser. It **must** verify the `Upstash-Signature` header with `@upstash/qstash`'s `Receiver` before doing anything — an unverified webhook here is a way for anyone who finds the URL to trigger a write to a connected WordPress/Ghost site on someone else's behalf. This is the same class of concern `lib/publish/url-safety.ts` already exists for (SSRF on `verify()`/`publish()`); this is its sibling on the inbound side.
4. On success: `publishDraft()` runs (persisting `remoteId`/`url` into `documents.publications` exactly like a manual publish does), row status → `sent`. On failure: status → `failed`, `error` set, **no automatic retry** — QStash already retries transient failures on its own schedule before giving up; a second retry layer on top would double-publish on a flaky-then-recovers CMS.
5. **Cancel** deletes the QStash message (`DELETE /v2/messages/:id`, hence storing `qstash_message_id`) and sets `status = 'canceled'`.

### Decisions worth recording

- **Publishes the article as it was at schedule time, snapshotted — not a live reference to the draft.** The alternative (re-read `documents` at delivery time) means an edit made after scheduling silently changes what goes live, with no confirmation step. Snapshotting is the same call `docs/growth-directions.md` made for images ("skip in v1, say so out loud") — a smaller, honest v1 over a larger one with a surprising edge case.
- **One scheduled publish per (document, target) at a time**, enforced in the UI, not the schema — scheduling a second one should cancel-and-replace, not queue two QStash messages for the same target.

### Tasks

| # | Task | Est. |
|---|---|---|
| 1 | Refactor `publishDraft()` out of the existing route | 2h |
| 2 | `scheduled_publications` table + migration | 3h |
| 3 | Schedule UI (date/time + target/mode picker next to `PublishButton`) | 4h |
| 4 | QStash producer — enqueue on schedule, cancel on delete | 3h |
| 5 | QStash consumer webhook + signature verification | 4h |
| 6 | List/cancel UI for a draft's pending schedules | 3h |
| 7 | Verification against a real QStash queue + a real WordPress/Ghost sandbox | 3h |

~22h, about 3 days — **after** Direction C, Task 3 exists.

---

## F. Usage dashboard

Split into a cheap v1 that needs no schema change, and an optional v2 that does. Ship v1 first and stop there unless the extra depth is actually asked for.

### v1 — request counts, from data that already exists

`generation_events` (`user_id`, `kind`, `created_at`) has been recording every UI generation attempt since Phase 2 — `lib/quota.ts`'s `recordUsage()` already inserts one row per call. Nothing needs to be added to write this data; it only needs to be read back and shown.

`app/api/usage/route.ts` — `GET`, signed-in only (reuses `currentUserId()` the way `guard()` does), returns the last 30 days of the caller's own `generation_events` grouped by day and by `kind`. At this app's actual volume (a free tool with daily-quota caps in the tens, not thousands), aggregating in application code after one `select` is simpler and cheaper to maintain than a Postgres RPC — add one only if row counts ever make that untrue.

UI: a new `/app/usage` route (reuses the shared `Navbar` — no plumbing needed there) or a `CollapsiblePanel` inline in the studio; a route reads better since "check my usage" is a distinct errand from "write an article," not a glance mid-write. A small inline bar chart is enough — no charting library pulled in for four bars a day times thirty days; hand-rolled `<svg>` bars, the same "no new dependency for a simple shape" call this app already made for the FAQ chevron and the step-rail progress dots.

### v1.1 — the API-key half

`apiKeyGuard()` (`lib/api-keys/auth.ts`) checks quota against Redis today, and Redis's sliding-window buckets are ephemeral (a ~2-day TTL, confirmed when Upstash Redis itself was verified for this project) — there's no durable history to chart per API key, only "how many are left in the current window." Showing a real per-key trend needs the same move Phase 2 already made for browser usage: a durable events row, written fire-and-forget the way `recordUsage()` is, from inside `apiKeyGuard()`'s success path.

```sql
-- Same "server-only" shape as generation_events: authenticated gets select
-- only (so a key's owner can see their own history in the dashboard),
-- service_role gets insert, no client-side insert policy at all.
create table public.api_key_events (
  id          bigint generated always as identity primary key,
  key_id      uuid not null references public.api_keys (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  status      text not null check (status in ('ok', 'rate_limited', 'error')),
  created_at  timestamptz not null default now()
);
```

Extends the same `/app/usage` page with a per-key tab once there's more than one key to compare — the key management UI (`ApiKeysPanel`) already exists from Direction C, Task 1.

### v2 — token/cost estimate (optional, do later)

Not built here on purpose. Every `generateObject`/`streamText` call already returns a `usage` object (the article route's `onFinish` already reads `usage.outputTokens` for the incomplete-draft warning — see the Studio UI refinement entry in `ROADMAP.md`), so capturing input/output tokens per call is mechanical. The part that isn't mechanical is a per-model $/token table that has to be hand-maintained against three providers' pricing pages, each of which changes without notice — the exact reason `docs/growth-directions.md`'s API rules already say "never leak provider errors verbatim, they change without notice." A stale cost estimate that's confidently wrong is worse than no cost estimate; only take this on when a real workspace-billing use case (Direction B2 territory) makes it worth the upkeep.

### Tasks

| # | Task | Est. |
|---|---|---|
| 1 | `/api/usage` route — aggregate `generation_events` by day/kind | 3h |
| 2 | `/app/usage` page, bar chart, no new dependency | 4h |
| 3 | `api_key_events` table + migration + wiring into `apiKeyGuard()` | 3h |
| 4 | Per-key tab on the usage page | 3h |
| 5 | Verification against a real Supabase + a real API key making real calls | 2h |

~15h for v1+v1.1, about 2 days. v2 not estimated — scope it only when it's actually next.

---

## Recommended order

**1. Repurpose (D)** — cheapest, no schema change, no new vendor, no dependency on anything. Same "shortest line to obviously more useful" logic `docs/growth-directions.md` used to put CMS publishing first among its three.

**2. Usage dashboard, v1 (F)** — also no schema change, reads data that has been silently accumulating since Phase 2. Worth having before investing further in anything metered, if only so the next decision ("is the free tier too generous?") is made from a real chart instead of a guess.

**3. Scheduled publish (E)** — gated on Direction C, Task 3 existing. Don't start this to avoid waiting; starting it early means standing up QStash's signature verification and delayed delivery from scratch, then redoing that work once Task 3 lands anyway.

**F v1.1** (API-key usage) slots in naturally once Direction C's key management (already built) has been live long enough that a second key exists to compare — no fixed position, follow demand.

The one thing to resist: building E's UI before Task 3's QStash setup exists, on the logic that "the schema can wait." The schema is the easy half; the webhook signature verification and the delayed-delivery mechanics are what actually depend on QStash being there, and building around a vendor that isn't wired up yet is how half-finished plumbing gets committed.
