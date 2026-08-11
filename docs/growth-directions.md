# Growth directions

Three directions, planned in depth: **CMS publishing**, **brand voice + teams**, **public API**. Each is written so it can be started independently, but the recommended order is at the bottom and it is not the order they're listed in.

A note that applies to all three: the `DraftStore` seam has now paid off twice (localStorage → Supabase without touching a component). Every direction below uses the same move — define the interface first, write one implementation, and let the second one prove the seam.

---

## A. Publish straight to a CMS

The direction with the shortest line to someone paying. "It writes articles" is a demo; "it puts articles on your blog" is a job someone was already doing by hand.

### The seam

```
lib/publish/
  index.ts        Publisher interface + registry
  wordpress.ts
  ghost.ts
  types.ts        PublishTarget, PublishResult, Credentials
```

```ts
interface Publisher {
  id: "wordpress" | "ghost";
  publish(input: {
    draft: Draft;
    credentials: Credentials;
    mode: "draft" | "publish";
    remoteId?: string;      // present on republish
  }): Promise<{ remoteId: string; url: string }>;
  verify(credentials: Credentials): Promise<{ ok: true } | { ok: false; reason: string }>;
}
```

`verify()` is not optional politeness. Credentials are entered once and used later; discovering they're wrong at publish time, after the article is written, is the worst possible moment.

### Which CMS first

**WordPress.** Not because it's the nicest API — Ghost's is nicer — but because it is where the clients are, especially SME clients in Vietnam. Ghost second: its Admin API is simple enough that it mostly validates the interface.

Notion, Sanity, and Webflow are all plausible thirds. Decide by who asks.

### Mechanics

- **WordPress**: REST API (`/wp-json/wp/v2/posts`) with an application password over Basic auth. Markdown must become Gutenberg blocks, not raw HTML, or the client's editor shows one ugly "Classic" block. This conversion is the real work in this direction — budget for it.
- **Ghost**: Admin API with a short-lived JWT signed from the admin key. Ghost accepts Lexical/mobiledoc; HTML via a source flag is acceptable.
- **Republish updates, never duplicates.** Store `remote_id` and `published_at` on the document. A second publish with a stored `remote_id` is a `PUT`. Without this, one impatient double-click puts two copies on a client's live blog.
- **Images**: skip in v1. Say so out loud rather than half-doing it.

### The security part — read before writing code

Storing another company's CMS credentials makes this app a target it wasn't before. A leaked table here means write access to clients' live websites.

- **Never store credentials in plaintext.** Encrypt application-layer with AES-GCM using a key from env, or use Supabase Vault. RLS alone is not sufficient — it protects against other users, not against a database dump.
- Credentials belong in their own table with no `select` policy for the client at all. The browser should never be able to read back a secret it stored; publishing happens server-side.
- Store the minimum: site URL, username, encrypted secret. Never the account password.
- Offer a disconnect that actually deletes the row.

### Tasks

| # | Task | Est. |
|---|---|---|
| 1 | `Publisher` interface + credentials table + encryption helper | 6h |
| 2 | Connect-a-site UI, `verify()` round trip, disconnect | 5h |
| 3 | Markdown → Gutenberg blocks converter | 8h |
| 4 | WordPress publisher + republish handling | 5h |
| 5 | Ghost publisher (validates the seam) | 4h |
| 6 | Publish button, target picker, status/error states | 4h |

~4 days.

---

## B. Brand voice + team workspace

Two features, one plan, because both change what goes into the prompt and who owns a document.

### B1. Brand voice

The user pastes 3–5 of their existing posts. The app extracts a **structured style profile** and injects it into `lib/ai/prompts.ts`.

```ts
const BrandVoiceSchema = z.object({
  averageSentenceLength: z.enum(["short", "medium", "long"]),
  person: z.enum(["first-singular", "first-plural", "second", "third"]),
  formality: z.number().min(1).max(5),
  vocabulary: z.array(z.string()),        // terms they actually use
  bannedWords: z.array(z.string()),       // terms they never use
  structuralHabits: z.array(z.string()),  // "opens with a question", "short lede"
  exampleOpenings: z.array(z.string()).max(3),
});
```

**Do not fine-tune a model.** A structured profile in the system prompt gets most of the benefit for none of the cost, latency, or lock-in — and it stays legible and editable by the user, which a fine-tune never is. Fine-tuning is the answer to a problem this product does not have.

The profile should be **shown and editable**. A user who can see "banned words: leverage, delve" and add to it trusts the output more than one handed an opaque "voice trained ✓".

Storage: `brand_voices` table, one row per workspace, selected in the brief form.

Est. ~2 days.

### B2. Team workspace

This one carries the most risk in the whole document, because it rewrites RLS policies that currently work.

Schema change:

```
workspaces          id, name, created_at, owner_id
workspace_members   workspace_id, user_id, role ('owner'|'editor'|'viewer')
documents           + workspace_id        ← new column
generation_events   + workspace_id
brand_voices        workspace_id
```

Migration path, in order, and not skippable:

1. Add `workspace_id` as nullable.
2. Backfill: one personal workspace per existing user, membership row as owner, set `workspace_id` on their documents.
3. Only then make it `not null`.
4. Replace the `auth.uid() = user_id` policies with membership checks.
5. Keep `user_id` as the author field — it is still useful, it just stops being the authorization key.

The new policy shape:

```sql
using (
  exists (
    select 1 from public.workspace_members m
    where m.workspace_id = documents.workspace_id
      and m.user_id = auth.uid()
  )
)
```

Write policies additionally check `role in ('owner','editor')`.

**Test the policies as a second user before shipping.** RLS is the only thing standing between one customer's drafts and another's, and a policy that is merely *plausible* passes every test that doesn't involve a second account. Add a seeded second account to the manual test checklist.

Quota moves from per-user to per-workspace at the same time — `generation_events.workspace_id` is what the quota counts. This is also what makes per-seat pricing expressible later.

Est. ~4 days, most of it in the migration and policy testing rather than the UI.

---

## C. Public API + API keys

The direction that turns a tool into a product other people build on. Also the largest lift, because of one thing:

### The decision that shapes everything: article generation is too slow for a synchronous API

An article takes 30–60s. Plenty of HTTP clients, gateways, and serverless platforms give up before that, and Vercel Hobby caps at 60s. So the API cannot simply expose what the UI does.

```
POST /v1/articles         → 202 Accepted { job_id, status: "queued" }
GET  /v1/jobs/:id         → { status, result? }
POST /v1/articles?stream  → SSE, for clients that can hold a connection
```

Plus a webhook callback (`callback_url`) so callers don't have to poll.

Short, cheap operations stay synchronous — `POST /v1/outlines` returns the outline directly, because it fits comfortably inside a request.

Queue: **Upstash QStash**. Upstash is already a dependency for rate limiting, so this adds a service you're already running rather than a new vendor. Inngest is the alternative if the job graph gets complicated; it won't for a while.

### API keys

```
api_keys    id, workspace_id, name, prefix, key_hash,
            created_at, last_used_at, revoked_at
```

- Format `blw_live_<random>`. The prefix is stored in the clear so a key can be identified in a list and in logs; the rest is stored **only as a hash**.
- Shown once, at creation. There is no "reveal key" — if it's lost, it gets rotated. Any product that can show you your key again is storing it recoverably.
- Revoke is a timestamp, not a delete, so usage history survives.
- Auth via `Authorization: Bearer blw_live_…`.

### API surface rules

- Version in the path (`/v1`). Additive changes only; anything breaking is `/v2`.
- **Idempotency keys** on every POST. A client that retries on timeout must not be billed twice for one article — and with 60s jobs, timeouts and retries are the normal case, not the edge case.
- Quota per key, tracked separately from UI quota, with `X-RateLimit-*` headers on every response.
- Errors: consistent shape, stable machine-readable `code`, human `message`. Never leak provider errors verbatim — they change without notice and sometimes contain prompt text.

### Docs

Write the OpenAPI spec first and generate from it. The repo already has a `postman-api-docs` skill for producing a bilingual VI/EN Postman collection — use it, so the published docs and the collection can't drift apart.

### Tasks

| # | Task | Est. |
|---|---|---|
| 1 | `api_keys` table, generation, hashing, revoke; key management UI | 6h |
| 2 | Bearer auth middleware + per-key quota + rate limit headers | 5h |
| 3 | Jobs table + QStash producer/consumer + webhook callbacks | 10h |
| 4 | `/v1/outlines`, `/v1/articles`, `/v1/jobs/:id` | 6h |
| 5 | SSE streaming variant | 4h |
| 6 | Idempotency keys | 3h |
| 7 | OpenAPI spec, docs page, Postman collection | 6h |

~5–6 days.

### Automation comes free after this

n8n, Zapier, and Make integrations are thin wrappers over a public API with key auth and webhooks. Once C exists, each is roughly a day. Building them *before* the API means writing the same auth and job handling three times, privately, in three vendors' formats. So automation isn't a separate direction — it's the payoff for doing C properly.

---

## Recommended order

**1. CMS publishing (A)** — shortest path to revenue, no schema risk, and it makes the existing product materially more useful to the people already using it.

**2. Brand voice (B1)** — cheap, and it improves the thing users actually judge: whether the writing sounds like them. Do it before teams; it's independent of the schema rewrite.

**3. Public API (C)** — bigger lift, and it wants the job queue built properly. Do it when someone has asked for it, and automation integrations follow almost free.

**4. Team workspaces (B2)** — last, deliberately. It rewrites the RLS policies protecting customer data, and that risk is worth taking when there's revenue to justify it, not before. Per-seat pricing is the reason to do it, so do it when there are seats to sell.

The one thing to resist: building C first because it's the most interesting. It is the most interesting. It is also the one with no customer waiting for it yet.
