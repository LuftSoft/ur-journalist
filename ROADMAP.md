# AI Blog Writer — Build Plan

**Goal**: a public, free-to-try AI writing tool that acts as a client magnet. Someone lands, types a topic, and 40 seconds later has a publish-ready article. The tool sells the developer, not the tool.

**Decisions locked in**
- Standalone Next.js app in `C:\Users\Admin\Videos\me\chat`, own Vercel deploy. The portfolio (`bui-ta-tan-ngoc`) is Vite + React 18 and stays untouched; it links here as a case study.
- Ship the no-auth demo first (Phase 1), layer auth + persistence later (Phase 2). Phase 1 is written so Phase 2 is additive, not a rewrite.
- Vercel AI SDK with a provider-swappable model layer — OpenAI or Anthropic chosen by one env var.

---

## 1. The differentiator

Every "AI blog writer" demo on the internet is: one prompt in, wall of text out. That is a toy and a client can tell.

This one is **outline-first**:

```
topic + options  →  streamed OUTLINE (structured, editable)
                 →  user edits / reorders / deletes headings
                 →  streamed ARTICLE, written section by section against the approved outline
                 →  editor + SEO panel + export
```

The outline-approval step is the whole pitch. It shows control, it shows product thinking, and it produces visibly better articles because the model writes against a fixed skeleton instead of rambling. It is also cheap — the outline uses a small model.

Secondary hooks worth the effort:
- **Bilingual VI/EN output** — matches your portfolio's existing audience, and most competing tools write mediocre Vietnamese.
- **SEO panel** — meta title, description, slug, keyword list, reading time. Generated in one structured call alongside the article.
- **Regenerate one section** — hover a section, regenerate just it. Cheap to build once sections are addressable, and it demos extremely well.

---

## 2. Stack

> **As built.** The versions below are what actually installed, which is ahead of
> what this plan originally assumed (Next 16, not 15; AI SDK v7, not v5). The API
> surface was verified against the installed packages rather than from memory.
> shadcn/ui was dropped: the component set needed is small enough that
> hand-rolled Tailwind primitives are lighter and avoid an interactive init step.

| Layer | Choice | Note |
|---|---|---|
| Framework | Next.js 16.3, App Router, TypeScript | Server Components by default |
| React | 19.2 | |
| Styling | Tailwind v4.3 | CSS-first config, tokens in `app/globals.css` |
| AI | Vercel AI SDK v7 (`ai`) | `generateObject`/`streamObject` for outline + SEO, `streamText` for prose |
| Providers | `@ai-sdk/openai`, `@ai-sdk/anthropic` | selected at runtime by env, never imported conditionally in client code |
| Markdown | `streamdown` | built for partial/streaming markdown; avoids the flicker `react-markdown` gets mid-stream |
| Rate limit | `@upstash/ratelimit` + Upstash Redis (free tier) | in-memory LRU fallback when env is absent (local dev) |
| Validation | `zod` | doubles as the AI SDK schema for structured output |
| Deploy | Vercel | |

Deliberately **not** in Phase 1: database, auth, payments, a rich text editor (WYSIWYG). Markdown textarea + live preview is enough and ships days earlier.

---

## 3. Provider-swappable model layer

One file owns every model decision. Nothing else in the codebase names a provider.

```
lib/ai/provider.ts
```

```ts
// shape, not final code
import { openai } from "@ai-sdk/openai";
import { anthropic } from "@ai-sdk/anthropic";

type Tier = "fast" | "quality";   // fast = outline/SEO, quality = prose

const MODELS = {
  openai:    { fast: "gpt-4o-mini",       quality: "gpt-4o" },
  anthropic: { fast: "claude-haiku-4-5",  quality: "claude-sonnet-4-5" },
} as const;

export function model(tier: Tier) { /* read AI_PROVIDER, return provider(MODELS[p][tier]) */ }
```

Why two tiers rather than one model: the outline and SEO calls are short and structured, so a small model does them at a fraction of the cost and half the latency. The prose call is the only place quality is visible. On a free public tool this split is the difference between a $40 and a $250 monthly bill.

Env:
```
AI_PROVIDER=openai            # openai | anthropic
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
AI_KILL_SWITCH=false          # flip to true to disable generation without redeploying
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
RATE_LIMIT_PER_DAY=5
```

`AI_KILL_SWITCH` matters more than it looks. This is a public unauthenticated endpoint spending your money — you want an off switch that is one Vercel env edit away.

---

## 4. File layout

```
chat/
  app/
    layout.tsx                     # fonts, theme, shell — server component
    page.tsx                       # landing: hero + the generator, server-rendered shell
    api/
      outline/route.ts             # POST → streamObject(Outline)
      article/route.ts             # POST → streamText, outline in body
      section/route.ts             # POST → streamText, single-section regenerate
      seo/route.ts                 # POST → generateObject(SeoMeta)
  components/
    generator/
      TopicForm.tsx                # client — topic, tone, length, language, audience
      OutlineEditor.tsx            # client — reorder/edit/delete headings
      ArticleStream.tsx            # client — streamed markdown, per-section actions
      SeoPanel.tsx                 # client
      ExportBar.tsx                # copy, download .md, download .html
    ui/                            # shadcn primitives
  lib/
    ai/
      provider.ts                  # the only file naming a provider
      prompts.ts                   # system prompts, VI + EN variants
      schemas.ts                   # zod: Outline, Section, SeoMeta, GenerateRequest
    rate-limit.ts
    store/
      index.ts                     # DraftStore interface  ← Phase 2 seam
      local.ts                     # localStorage impl (Phase 1)
    markdown.ts                    # md → html for export, reading time, word count
  ROADMAP.md
```

**The `lib/store/` seam is the thing that makes Phase 2 cheap.** Phase 1 writes drafts to `localStorage` behind a `DraftStore` interface (`list`, `get`, `save`, `remove`). Phase 2 adds `lib/store/supabase.ts` implementing the same interface and swaps the export. No component changes.

---

## 5. Performance rules that actually apply here

From the Vercel React guidelines, the ones that bite on this specific app:

- **`async-api-routes`** — in the article route, kick off the model call before awaiting rate-limit/validation results where order allows; await as late as possible. This app's whole perceived quality is time-to-first-token.
- **`rerender-use-deferred-value`** — the streamed article re-renders on every token. Wrap the markdown preview's input in `useDeferredValue` so the outline editor and buttons stay responsive during a 40-second stream. Skipping this is the single most common way these demos feel janky.
- **`bundle-dynamic-imports`** — `next/dynamic` the markdown renderer and the export/HTML path. They are not needed for first paint and they are the two heaviest modules.
- **`async-suspense-boundaries`** — landing page shell (hero, copy, examples) is a static Server Component; only the generator island is client. First paint should not wait on anything.
- **`rerender-no-inline-components`** — `OutlineEditor` rows will tempt you to define the row component inline. Don't; it remounts every heading on every keystroke.
- **`server-serialization`** — do not pass the full article string down through props to several client components. One owner of the string, siblings get what they need.

---

## 6. Cost & abuse control

A free public LLM endpoint gets abused within a week of getting any traffic. Non-negotiable for Phase 1:

1. **IP rate limit** — 5 generations/day, Upstash sliding window. Returns `429` with a friendly "come back tomorrow, or hire me" upsell (that upsell is the magnet doing its job).
2. **Hard token caps** — `maxOutputTokens` on every call. An article is capped around 2000 tokens; nobody needs your endpoint writing a novel.
3. **Input caps** — topic ≤ 200 chars, keywords ≤ 10, validated with the same Zod schema on both client and route. Reject long pasted text; that's a prompt-injection and cost vector, not a use case.
4. **`maxDuration = 60`** in each route (Vercel Hobby allows 60s on Node runtime) so a hung call cannot bill forever.
5. **Kill switch** as above.

If it does get hammered, add Cloudflare Turnstile — a ~1 hour job, and cheap to leave for when it's needed rather than build up front.

---

## 7. Phases

### Phase 1 — The demo magnet — **built**

All 13 tasks below are implemented; `pnpm lint` and `pnpm build` pass. What has
**not** been verified is the actual generation output, because that needs an API
key — see "Open risks". Everything up to the model call is exercised and working,
including the missing-key guard path.

Deviations from the original plan, and why:
- **shadcn/ui dropped** — small component surface, hand-rolled primitives are lighter.
- **Plain `fetch` for prose streams**, `useObject` only for the outline. Partial-JSON
  parsing is genuinely hard and worth a hook; plain text is not, and a raw reader
  avoids keeping a stream protocol in sync with the server.
- **`allowedDevOrigins` added to `next.config.ts`** — without it, opening the dev
  server on any host other than `localhost` renders but never hydrates.

Original estimates, kept for reference:

| # | Task | Est. |
|---|---|---|
| 1 | `create-next-app` + Tailwind v4 + shadcn init + env plumbing | 2h |
| 2 | `lib/ai/provider.ts`, `schemas.ts`, `prompts.ts` (VI + EN) | 3h |
| 3 | `api/outline` — `streamObject`, wired to `useObject` on the client | 3h |
| 4 | `TopicForm` + `OutlineEditor` (edit, reorder, delete) | 5h |
| 5 | `api/article` — `streamText` against approved outline, section-tagged | 4h |
| 6 | `ArticleStream` + streamdown + `useDeferredValue` | 4h |
| 7 | `api/section` regenerate-one-section | 2h |
| 8 | `api/seo` + `SeoPanel` + reading time / word count | 2h |
| 9 | `ExportBar` — copy MD, download .md, download .html | 2h |
| 10 | Rate limit + kill switch + error/429 states | 3h |
| 11 | Landing page: hero, 3-step explainer, sample output, your CTA | 4h |
| 12 | Design pass — this is a portfolio piece, budget real time here | 5h |
| 13 | Deploy, domain, OG image, analytics | 2h |

**Ship criterion**: a stranger on a phone gets from landing to a copied article without instructions.

### Phase 2 — Product — **built**

- Supabase auth (Google + magic link), `SessionProvider`, `/auth/callback`.
- `documents` + `generation_events` tables with RLS (`supabase/migrations/0001_documents.sql`).
- `lib/store/supabase.ts` behind the existing `DraftStore` interface — the seam held, no component rewrites.
- Draft history, autosave (debounced, never mid-stream), open, delete.
- Per-user quota (`RATE_LIMIT_PER_DAY_SIGNED_IN`, default 25) replacing the IP limit for signed-in users; the 429 for anonymous visitors now names signing in as the way to get more.

Decisions worth recording:
- **Supabase stays optional.** With the env vars blank the app runs fully anonymous — localStorage drafts, IP limit, no sign-in UI. Anything else would have made the free demo depend on a database it does not need.
- **Rename is title editing.** The outline title *is* the draft name and it stays editable after writing, so a separate rename control would have been a second way to do one thing.
- **Usage is recorded on attempt, not on success**, and written only with the service role key. `generation_events` deliberately has no insert policy: a client that can write its own usage rows can also decline to, which makes a quota decorative.
- **Next 16 renamed `middleware.ts` to `proxy.ts`** — the session-refresh hook lives there. Build output confirms it loads (`ƒ Proxy (Middleware)`).

#### Verification pass — against a real Supabase

The three items previously listed as unverified have now been run against a live
stack (`npx supabase start`; `supabase/config.toml` is checked in). **All three
were broken, and none of the breakage was visible from reading the code.**

1. **Missing table grants — Phase 2 was dead on arrival.** Every request failed
   with `permission denied for table documents`, service role included. Supabase
   ships default privileges for `public`, but they belong to the `supabase_admin`
   role, so they do not apply to tables created by `postgres` — which is what
   runs both migrations and the SQL editor. RLS never even got consulted. Fixed
   with explicit grants in both migrations; `anon` is deliberately granted
   nothing.
2. **The auth callback bounced the browser to a different origin.**
   `NextResponse.redirect(new URL(path, new URL(request.url).origin))` uses the
   origin Next reconstructs, not the host the request arrived on. The session
   cookie was set on one origin and the browser sent to another, where it is
   never sent back — sign-in silently did nothing. In production this triggers on
   apex vs `www`, custom domain vs `*.vercel.app`, and every preview URL. Fixed
   by emitting a *relative* `Location`, which the browser resolves against the
   URL it actually requested.
3. **Sign-in dropped the user on the landing page.** `AuthPanel` lives on `/app`
   but passed no `next` param, so the callback fell through to its `/` default.
4. **A stored draft missing one key crashed the studio.** Both stores cast
   `jsonb` / localStorage JSON straight to the domain types. Opening a draft
   whose `brief` had no `keywords` threw in `TopicForm` on
   `brief.keywords.join()`. Added `lib/store/normalize.ts`: stored drafts are
   untrusted input and are now repaired field by field, defaults over rejection —
   a malformed draft is still someone's writing.

Verified working after the fixes: magic-link round trip end to end (link → code
exchange → back on the *same* origin, signed in); sign-out; draft list, open and
render from the account; per-user quota returning 429 with the signed-in message
and the `RATE_LIMIT_PER_DAY_SIGNED_IN` ceiling, not the anonymous upsell; and
`scripts/verify-rls.mjs` — 14 assertions with two real users covering cross-user
read/update/delete on `documents`, the absent `generation_events` insert policy,
the `updated_at` trigger, and cascade on user delete. `pnpm lint` and `pnpm
build` pass.

**Still not verified:** Google OAuth (needs real provider credentials), and
anything requiring a model call — the quota 429 was reached with a placeholder
key, which is honest because the guard returns before the provider is touched.

### Phase 3 — Landing page + chat widget — **built**

Marketing landing at `/`, tool at `/app`, lead-capture chat widget. Plan: [`docs/landing-page.md`](docs/landing-page.md).

**Measured result**: `/` went from 1132 KB to 570 KB of JavaScript while *gaining* a full landing page and a chat widget. Two changes did it — moving the generator to `/app`, and scoping `SessionProvider` to an `/app`-only layout so Supabase stops shipping to the landing (144 KB on its own).

Decisions worth recording:
- **All animation is CSS**, no library. Scroll-driven work uses `animation-timeline: view()` behind `@supports`, written so the default state is *visible* and animation is the enhancement — inverted, every non-supporting browser would render a blank page.
- **The chat widget has its own kill switch and its own rate-limit namespace.** Chat turns are far cheaper to spam than articles; sharing the article budget would let a bot exhaust a real user's quota, and sharing the kill switch would mean shutting down an abused widget also takes down the product demo.
- **No vector database for the widget.** A few KB of knowledge goes inline in the system prompt. Retrieval would add infrastructure, latency, and a failure mode for a problem that does not exist.
- **Buying intent is detected with keywords, not a second model call.** Classifying one short message would cost more than answering it, and the worst failure is a form appearing a turn late.
- **`leads` has RLS enabled and no policies at all** — only the service role can write it. A `for insert` policy on a public table eventually becomes a way to enumerate everyone's email.

Bug found and fixed during verification: `stream.reset()` ran immediately after the request resolved and wiped `error` in the same tick it was set, so failures never reached the screen — in both the chat widget and the article's section-rewrite path.

Verified: lint and build pass; landing renders; chat panel opens with focus moving to the input, Escape closes it and returns focus to the trigger; the 503 guard now displays; `robots.txt` and `sitemap.xml` generate. **Not verified**: real narrow-viewport mobile layout (the browser tooling here would not actually resize the viewport), and anything needing a live API key.

### Phase 4 — Growth directions

Three directions planned in depth in [`docs/growth-directions.md`](docs/growth-directions.md): CMS publishing, brand voice + team workspaces, public API.

Recommended order — **CMS publish → brand voice → public API → team workspaces** — and the reasoning matters more than the list: publishing is the shortest path to revenue, brand voice is cheap and improves the thing users judge, the API needs a job queue because 30–60s generations can't be synchronous, and team workspaces go last because they rewrite the RLS policies protecting customer data.

Automation (n8n / Zapier / Make) is not a separate direction — it falls out of the public API almost for free, and building it first means writing auth and job handling three times in three vendors' formats.

#### B1 — Brand voice — **built, verified against a real stack**

Built out of order relative to the recommendation above (CMS publishing is
still untouched) — a deliberate choice for this pass, not a reversal of the
priority call in `docs/growth-directions.md`.

- `lib/ai/schemas.ts` — `BrandVoiceProfileSchema` (sentence length, person,
  formality 1-5, vocabulary, banned words, structural habits, example
  openings) and `BrandVoiceExtractRequestSchema` (3-5 pasted samples, capped
  like every other input in this app). `BriefSchema` gained one field,
  `brandVoice: BrandVoiceProfileSchema.nullable()`. That single addition is
  what makes the feature nearly free everywhere else: `ArticleRequestSchema`,
  `SectionRequestSchema` and `SeoRequestSchema` all embed `BriefSchema`
  already, so the profile reaches every generation route with no server-side
  DB lookup and no route-by-route wiring.
- `lib/ai/prompts.ts` — one new `brandVoiceContext()` folded into the
  existing `briefContext()`, so outline, article, section-rewrite and SEO
  prompts all pick it up through the one function they already called.
- `app/api/brand-voice/route.ts` — `generateObject` against the "fast" tier,
  same shape as the SEO route. Structured profile, not a fine-tune: cheaper,
  faster, stays legible and editable, no training lock-in.
- `supabase/migrations/0003_brand_voices.sql` + `lib/brand-voice/store.ts` —
  one row per saved voice, scoped to `user_id` (not `workspace_id`; B2 hasn't
  been built, and bolting on a column a table like this would only repeat
  B2's own nullable-then-backfill migration dance early for no reason).
  Signed-in only, deliberately — no localStorage fallback the way drafts
  have one, because a voice that lives in one browser until it's cleared
  doesn't serve the "reuse it across sessions" job it exists for.
- `components/generator/BrandVoicePanel.tsx` — paste samples → extract →
  edit every field → save/name → pick from a list, wired into `Studio.tsx`
  next to the brief. The profile is shown and editable before *and* after
  saving, on purpose: a user who can see and correct "banned words: leverage,
  delve" trusts the output more than an opaque "voice trained ✓".

Verified for real, not just built:
- `pnpm lint` and `pnpm build` pass (TypeScript included).
- Extraction called against a live Gemini key with three pasted Vietnamese
  samples — correct structured output, no truncation, formality and person
  matched what a human would read off the samples.
- That extracted profile round-tripped through `/api/outline` and
  `/api/article` against the same live key: the resulting outline and
  article opened with a first-person anecdote, matching the "opens with a
  personal anecdote" habit and first-singular person the extraction found —
  the prompt injection actually changes the output, not just accepted
  silently.
- `supabase/migrations/0003_brand_voices.sql` applied to a real local
  Supabase Postgres (not just read for syntax) and
  `scripts/verify-brand-voice-rls.mjs` — 13 assertions with two real users:
  owner insert/read/upsert/delete, forged `user_id` insert rejected,
  cross-user read/list/update/delete all blocked, `updated_at` trigger fires,
  cascade on user delete. The existing `scripts/verify-rls.mjs` (documents +
  generation_events) re-run clean afterward — 14/14, no regression.

Not verified: the `BrandVoicePanel` UI itself through a real browser click
path (sample paste → extract → save → select → generate). The API and
storage layers it calls were verified directly instead, which is where the
Phase 2 grant/redirect bugs actually lived — but a browser-driven pass would
still be the way to catch anything UI-only.

---

## 8. Portfolio integration

Once live:
- Case-study entry in `bui-ta-tan-ngoc/src/content/projects/{en,vi}/ai-blog-writer.mdx` — problem, the outline-first decision, the cost architecture, results. Write the *decisions*, not the feature list; that's what reads as senior.
- Link out to the live tool from the hero or featured-projects section.
- A 20-second screen recording of the outline → article flow. Autoplaying muted loop on the case-study card converts far better than a screenshot.

---

## 9. Open risks

- **Vercel Hobby 60s limit** — a long article can approach it. Mitigated by the token cap and by streaming (the response starts immediately; the limit applies to the whole function). If it becomes real, generate section-by-section in separate requests, which the section-addressable design already allows.
- **Vietnamese output quality** — varies by provider. Test both early with the same prompt; this is a concrete reason the swappable provider layer earns its keep.
- **Streaming markdown flicker** — partial markdown (an unclosed ``` fence, a half-written table) renders badly mid-stream. `streamdown` handles this; verify early rather than at the end.
- **Generation output** — resolved. Verified end to end against a real key (Gemini, via a third provider added to the model layer — see below): outline → article → section → SEO all run and produce clean, well-structured Vietnamese. Not yet run against OpenAI or Anthropic keys, so provider-specific prompt tuning is still open.
- **AI SDK v7 API surface** — resolved. Signatures were verified against the installed package (`streamObject`/`streamText`/`toTextStreamResponse`/`useObject`) rather than assumed, since v7 postdates what this plan was written against.

### Verification pass — against a real Gemini key

The only key available was a free Google AI Studio ("Gemini") key, so `lib/ai/provider.ts` gained a third `google` provider (`@ai-sdk/google`) alongside OpenAI and Anthropic — same tier split, same "one file names providers" rule. Two real bugs surfaced immediately, neither visible from reading the code:

1. **The obvious model IDs are dead.** `gemini-2.5-flash` / `-flash-lite` / `-pro` all 404 for this key's account tier ("no longer available to new users"). Switched to Google's `-latest` aliases (`gemini-flash-latest`, `gemini-flash-lite-latest`), which track whatever Google currently serves instead of a snapshot that expires on its own schedule.
2. **Thinking tokens silently ate the output budget.** Both `-latest` aliases think by default, and thinking tokens are drawn from the same `maxOutputTokens` as the answer. Invisible at the article cap (2600) — broke outright at the tight caps (outline/section 900, seo/chat 400): the model spent the whole budget deliberating and got truncated mid self-check, so the client received a fragment of the model's internal checklist instead of content. Fixed with `providerCallOptions()` in the provider layer, spread into all five `generateText`/`streamText`/`generateObject`/`streamObject` calls. `thinkingBudget: 0` (fully off) is rejected outright by the API for both aliases in use; `128`, the documented floor, is accepted and leaves the rest of the cap for the answer.

Verified after the fix: outline, article, section-regenerate and SEO all called for real, producing complete, well-formed Vietnamese output with no truncation or leaked reasoning. Chat widget uses the same fix but wasn't separately re-tested.
