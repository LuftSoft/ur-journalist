# AI Blog Writer — Build Plan

**Goal**: a public, free-to-try AI writing tool that acts as a client magnet. Someone lands, types a topic, and 40 seconds later has a publish-ready article. The tool sells the developer, not the tool.

**Decisions locked in**
- Standalone Next.js app in `C:\Users\Admin\Videos\me\chat`, own Vercel deploy. The portfolio (`bui-ta-tan-ngoc`) is Vite + React 18 and stays untouched; it links here as a case study.
- Ship the no-auth demo first (Phase 1), layer auth + persistence later (Phase 2). Phase 1 is written so Phase 2 is additive, not a rewrite.
- Vercel AI SDK with a provider-swappable model layer — OpenAI or Anthropic chosen by one env var.

**Where this stands** (updated 2026-08-21): Phases 1–3 and Phase 4 Direction
A (CMS publishing, all 6 tasks) are built and verified. Direction B1 (brand
voice) is built and verified. **Direction C (public API) Tasks 1–4 are now
all built and verified** — key management, Bearer auth, the QStash job
queue, and all three `/v1/*` routes (`outlines`, `articles`, `jobs/:id`),
including a real end-to-end round trip through QStash's local dev server
(see the "Task 3 + the rest of Task 4" entry under Direction C below; a
Windows-only `tar` bug in that SDK's dev-server bootstrap is recorded there
too, since the next person enabling `QSTASH_DEV=true` on Windows will hit it
identically). Only Tasks 5–7 (SSE streaming, idempotency keys, OpenAPI
docs) remain in that direction. A site-wide UI pass also landed earlier: dev
port 5678, a shared responsive navbar, and a light/dark theme +
scroll-reveal motion system (see the "Site-wide UI pass" entry after Phase 3
below). A follow-up **Studio UI refinement** landed 2026-08-20 on top of
that: shared `Panel`/`AutoTextarea` primitives, a `StepRail` progress
indicator, incomplete-draft detection for early-terminated article streams,
and a `.surface`/`.field` CSS layer replacing six components' hand-rolled
card/input styles (see the entry right after "Site-wide UI pass" below).
**Direction D (repurpose)**, planned in `docs/growth-directions-ii.md`, is
built and verified against a real model call (see its own entry after
Direction C below). **Direction F v1 (usage dashboard)** is built and
verified against a real local Postgres and a real signed-in browser session
(its own entry right after D's). **Direction E (scheduled publish)** was
gated on Direction C Task 3/QStash, which is now done — it is next up, still
just the plan today.

**Next up, in order**:
1. **Direction E (scheduled publish)** — its own gate (Direction C
   Task 3/QStash existing) is now satisfied; still just the plan in
   `docs/growth-directions-ii.md`, nothing built yet.
2. Direction C, Tasks 5–7 (SSE streaming, idempotency keys, OpenAPI spec +
   docs) — the rest of Task 4 (`/v1/articles`, `/v1/jobs/:id`) now exists, so
   these are unblocked too; not started.
3. Direction B2 (team workspaces) — deliberately last in the original
   recommended order; rewrites the RLS policies protecting customer data, do
   it once there's revenue to justify the risk.

Full as-built detail, what's verified vs. not, and every deviation from the
original plan: §7 below, under each phase/direction's own heading.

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

#### Site-wide UI pass — shared navbar, light/dark theme, `motion` — **built, verified**

Three asks done together (2026-08-17): dev port moved to 5678, a shared responsive `Navbar`, and `motion` added for scroll reveals, a light/dark theme toggle, and navbar/menu motion. Not a phase from the original plan — a UI pass across what Phases 1–4 had already built.

- **Port 5678** — `package.json`'s `dev`/`start` scripts, `lib/site.ts`'s dev fallback, `supabase/config.toml`'s `site_url`/`additional_redirect_urls` (this one matters: a stale port there silently breaks the magic-link redirect), and the two docs that named 3000.
- **`components/layout/Navbar.tsx`** — rendered once from the root layout, replacing the per-page inline back-link `/app` used to hand-roll. Deliberately carries no session/auth state: `app/app/layout.tsx` scopes Supabase to `/app` specifically so the landing bundle never pays for it (its own comment says so), and a Navbar in the root layout reading session state would undo that. Responsive via the same `hidden sm:*` pattern already used elsewhere in this codebase, not a new one; the mobile drawer is `motion`'s `AnimatePresence`, with the same "Escape closes and returns focus to the trigger" shape `ChatWidget.tsx` established.
- **Light/dark theme, added from scratch** — the app had exactly one theme before this (the `--color-ink-*` scale was hardcoded dark; `paper` was always a separate fixed-light surface for the article itself, not a site theme). Implementation:
  - `components/theme/ThemeScript.tsx` — a `beforeInteractive` inline script setting `<html data-theme>` from `localStorage`/system preference before hydration, so there's no flash of the wrong theme. `app/layout.tsx`'s `<html>` needs `suppressHydrationWarning` because of it — the server can't know a visitor's stored preference, so this specific mismatch is expected, not a bug.
  - `app/globals.css` — light values for the `--color-ink-*` tokens under `:root[data-theme="light"]`, overriding the same custom properties the original `@theme` block defines. Every existing `bg-ink-900`/`text-ink-200`/`border-ink-800`/etc. utility across every component repaints automatically; **no component needed a `dark:` variant added**. `--color-paper*` stays fixed on purpose — it's the article's own always-light surface (see `Button.tsx`'s `paper` variant), independent of the site theme.
  - **`--color-on-accent` is a new, separate fixed token**, not one of the invertible `ink-*` ones. Six spots (`Button.tsx`'s primary variant, `MagneticCta`, `ChatWidget`'s bubble/trigger, the skip-link, the pricing CTA) used `text-ink-950` for text sitting on `bg-accent`. Once `ink-950` inverts to near-white for light mode, that text would've gone near-white-on-amber and stopped being legible — the accent color itself doesn't change with theme, so text paired with it can't either. All six moved to `text-on-accent`, which never changes.
  - **`components/theme/ThemeToggle.tsx` keeps the theme out of React state entirely** — it reads/writes `<html data-theme>` straight from the DOM. Putting it in state would resurface the exact hydration-mismatch problem `ThemeScript` exists to dodge: the server can't guess a visitor's stored theme, so a component whose *render output* depends on it would have to pick one and risk warning (or flashing) when the client disagrees. Both icons render unconditionally instead; a `[data-theme]` CSS selector shows the right one, resolved before paint.
  - **Theme-switch animation is the native View Transitions API**, feature-detected and skipped under `prefers-reduced-motion`, not a `motion`-driven overlay — a circular `clip-path` wipe from the toggle button's position (`::view-transition-new(root)` in `globals.css`), which is exactly what the API is for and needed no extra JS animation. `motion`'s imperative `animate()` (not component state — see above) adds a small icon-rotate flourish on the same click.
  - **`components/motion/Reveal.tsx`** replaces the old CSS-only `.reveal` (`animation-timeline: view()`, which needed an `@supports` fallback for browsers without scroll-driven animation support — that whole rule was deleted). `whileInView` runs on `IntersectionObserver` instead, so behavior is identical everywhere Next 16 targets. Used on every landing section that had `.reveal` plus the "difference" section and `/app`'s "How it works", which didn't.
- **`animate` imports from `"motion/react"` everywhere, never the root `"motion"` package** — both subpaths ship in the one installed `motion` dependency; importing only the React subpath keeps Navbar, Reveal, and ThemeToggle sharing one bundle instead of two separately-chunked copies of the animation engine.

Bugs the verification pass caught, not review:
1. **Hydration-mismatch warning on every load.** React 19 diffs the `<html>` tag's attributes during hydration, so `ThemeScript`'s `data-theme` — set by raw `setAttribute`, entirely outside React — got flagged as a mismatch. Fixed with `suppressHydrationWarning` on `app/layout.tsx`'s `<html>` (the documented fix for exactly this situation; visible in the browser console, not from reading the code).
2. **Unhandled promise rejection on a fast repeat click.** `document.startViewTransition()` rejects its in-flight promises (`InvalidStateError`) if a second transition starts before the first finishes — documented browser behavior, not a bug in the click handler, but left uncaught it surfaced as a console exception. Fixed by attaching empty `.catch()`s to `.ready`/`.finished`; the DOM update itself was never affected either way.

Verified: `pnpm lint`, `tsc --noEmit`, `pnpm build` all pass. Driven through a real `pnpm dev` on 5678 with `mcp__claude-in-chrome`: landing and `/app` render in both themes, theme choice persists across a client-side nav between them, the circular reveal plays and reverses cleanly on rapid re-clicks with no console errors, scroll reveals fire on both pages, `X-RateLimit-*`-style console noise is absent (checked `onlyErrors`/pattern-filtered console on every navigation). Bundle cost measured honestly with the repo's own `scripts/measure-js.mjs` against a real `next start`: landing's first-load JS went from **570 KB to 730.9 KB uncompressed** — the real, inherent cost of a navbar-with-mobile-menu, a theme system, and scroll reveals shipping on every route via the root layout, not a regression to fix, but worth recording the way Phase 3's 1132→570 KB reduction was.

**Not verified**: real narrow-viewport rendering. `resize_window` did not actually change the tab's `window.innerWidth` in this session (confirmed via direct JS — the window stayed 1104px regardless of the requested size), a repeat of the same tool limitation Phase 3's own verification pass already hit and noted. Checked instead by reading the rendered DOM's classes and computed `display` values, which is why this is called out rather than silently assumed: the mobile nav's Tailwind classes (`hidden sm:flex`, `sm:hidden`) are the identical pattern already proven elsewhere in this codebase, but a real sub-640px screenshot never happened this pass.

#### Studio UI refinement — shared `Panel`/`AutoTextarea`, incomplete-draft detection — **built, verified statically**

A second UI pass (2026-08-20) on top of the one above, this time on the studio itself rather than the site shell. Landed as one uncommitted batch across 16 files plus 4 new ones; reviewed file-by-file and verified before committing.

- **`components/ui/Panel.tsx`** — `Panel` (the one card shape six components each hand-rolled with drifted padding/heading styles) and `CollapsiblePanel` (same card behind a disclosure, with a `summary` line shown collapsed). `BrandVoicePanel`, `PublishPanel`, and `ApiKeysPanel` moved to `CollapsiblePanel`: signed-out, these used to render as three full-height cards whose entire content was one line of grey "sign in to…" text, sitting above the fold on the page whose whole job is "type a topic and watch it work". `DraftList` and `SeoPanel` moved to plain `Panel`.
- **`components/generator/StepRail.tsx`** — a brief → outline → article progress indicator across the top of the studio. The outline-approval gate is this product's entire pitch and nothing in the UI previously said a step 2 and 3 were coming; purely a display of `step`, not a navigation control (jumping back to the brief means discarding a generated outline, which the existing "Start over" button already handles).
- **`components/ui/AutoTextarea.tsx`** — replaces `OutlineEditor`'s `input`/`textarea rows={keyPoints.length}` fields, which assumed one line per value. Real Vietnamese outlines wrap to two or three lines per field in the ~28rem rail, so the editable outline — the entire pitch — was rendering clipped and scrollbar-striped. Measures via `useLayoutEffect` + `scrollHeight` rather than CSS `field-sizing: content` (not universally supported yet).
- **`lib/ui.ts`** — `INPUT_CLASS`/`SELECT_CLASS`/`LABEL_CLASS` deduplicated out of four components (`TopicForm`, `BrandVoicePanel`, `PublishPanel`, `ApiKeysPanel`) that had each declared their own copy and drifted (`py-2` vs `py-2.5`, two different focus treatments). `PublishButton` and `AuthPanel` deliberately kept their own local copies — different visual context (paper-toolbar and navbar dropdown respectively), not an oversight.
- **`app/globals.css`** — new `@layer components` primitives: `.surface`/`.surface-lift` (the card treatment above), `.field`/`.select-field`/`.select-field-paper` (inputs, with a CSS `background-image` chevron instead of a wrapper element so it drops into any layout unchanged), `.rule`/`.rule-top` (faded section dividers, replacing flat `border-t border-ink-800` across every landing section). Plus a fixed, very-low-contrast radial-gradient wash behind the page (`body::before`, `-z-10`, `pointer-events: none`) so a flat `#0b0b0d` page stops reading as unstyled dark mode, and `--surface-shadow`/`--surface-highlight` tokens that invert correctly under the light theme (a light card needs a real shadow, not a highlight).
- **Incomplete-draft detection.** `lib/markdown.ts`'s new `missingSectionCount()` counts `## ` sections in the article against the approved outline's section count. Found because Gemini returns `finishReason: "other"` on some Vietnamese prompts partway through, and a text stream has no channel to carry that — the request still lands as a clean 200 with half an article in it. `ArticleView` now shows a "Incomplete draft" banner with a "Write it again" button (wired to `Studio`'s existing `writeArticle`) when this is nonzero and nothing is still streaming. `app/api/article/route.ts` separately logs `onFinish` server-side when `finishReason !== "stop"` — the operator's half of the same problem, since the client can never see the actual finish reason.
- Landing (`app/page.tsx`) gained a four-stat proof row under the hero CTAs (the column used to just end in empty space beside the demo card) and a disclosure chevron on FAQ items. `/app` (`app/app/page.tsx`) merged the floating `AuthPanel` and the page title into one header row instead of two stacked ones. `components/layout/Navbar.tsx` gained an active-route underline (`layoutId`-animated) and a small brand mark; also fixed a `motion.line` console warning (`y1`/`y2` must be present as static attributes, not only inside `animate`, or `motion` can't read a DOM value to animate from).

Verified: `npx tsc --noEmit`, `npm run lint`, `npm run build` all pass clean. Every changed file's diff was read in full and cross-checked for wiring (new props threaded through, no leftover dead classes, shared primitives actually adopted where the code comments claim). **Not verified**: an actual browser click-through — the Claude-in-Chrome extension was not connected in this session, so no live render, theme toggle, or incomplete-draft banner was seen firing in a real page load. Recommended before calling this fully done: one real `npm run dev` pass in a browser, especially the `AutoTextarea` measurement on a real streamed outline and the new incomplete-draft banner (which requires provoking an early Gemini finish to trigger).

### Phase 4 — Growth directions

Three directions planned in depth in [`docs/growth-directions.md`](docs/growth-directions.md): CMS publishing, brand voice + team workspaces, public API.

Recommended order — **CMS publish → brand voice → public API → team workspaces** — and the reasoning matters more than the list: publishing is the shortest path to revenue, brand voice is cheap and improves the thing users judge, the API needs a job queue because 30–60s generations can't be synchronous, and team workspaces go last because they rewrite the RLS policies protecting customer data.

Automation (n8n / Zapier / Make) is not a separate direction — it falls out of the public API almost for free, and building it first means writing auth and job handling three times in three vendors' formats.

Three more directions, **planned but not started**, in [`docs/growth-directions-ii.md`](docs/growth-directions-ii.md): repurpose (one article → social/email formats), scheduled publish (gated on Direction C Task 3 / QStash existing first), and a usage dashboard. Recommended order there: repurpose → usage dashboard v1 → scheduled publish.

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

#### A — CMS publishing — **all six tasks built; task 3 basic**

All six tasks from `docs/growth-directions.md`'s table: Publisher interface +
credentials table + encryption helper; connect-a-site UI, `verify()` round
trip, disconnect; WordPress publisher + republish handling; Ghost publisher;
publish button/target picker/status states. Task 3 (Markdown → Gutenberg) is
done at a *basic* level, not the full 8h estimate — and it's WordPress-only
by nature, since Ghost's own editor (Lexical) has no Gutenberg-block concept
to convert into.

- `supabase/migrations/0004_publish_targets.sql` — goes one step further than
  `documents`/`brand_voices`: **no grant to `authenticated` at all**, not just
  no policy (same shape as `leads`, extended). The secret has to be encrypted
  with a server-only key before it's ever written, so a browser insert
  couldn't produce a valid row regardless of policy — every read and write
  goes through `lib/publish/store.ts` on the service-role client, filtering
  `user_id` explicitly in code (the same shape `lib/quota.ts`'s `userQuota()`
  already uses, and for the same reason: the service role bypasses RLS).
- `lib/publish/crypto.ts` — AES-256-GCM, key from `CREDENTIALS_ENCRYPTION_KEY`
  (32 raw bytes, base64). `iv + auth tag + ciphertext` in one base64 column.
- `lib/publish/types.ts` + `registry.ts` — the `Publisher` interface and a
  `MODELS`-shaped registry; a connector self-registers by importing
  `registerPublisher` from `registry.ts` directly rather than the barrel
  (`index.ts`), which avoids a circular import back through itself.
- `lib/publish/wordpress.ts` — the first real connector. `verify()` does an
  actual round trip (`GET /wp-json/wp/v2/users/me` over Basic auth with an
  application password). `publish()` posts to `/wp-json/wp/v2/posts` (or
  `/posts/:id` when a `remoteId` is passed in, for update-not-duplicate),
  with `content` run through `lib/publish/gutenberg.ts` rather than raw HTML.
- `lib/publish/gutenberg.ts` — Task 3, at a basic level: walks `marked`'s
  block-level token list and wraps headings, paragraphs, lists, blockquotes,
  code and rules in their native `<!-- wp:… -->` Gutenberg comments, so the
  block editor recognizes them instead of showing one opaque "Classic"
  block. Anything without a direct mapping (tables, raw HTML passthrough)
  falls through to a `wp:html` block rather than being dropped. Not full
  fidelity — nested lists inside list items aren't recursed into, for
  instance — but real output, smoke-tested against a sample with every
  covered block type: tags balanced, every block type present, no exceptions.
- `lib/publish/url-safety.ts` — `verify()`/`publish()` fetch a URL the user
  supplies, which is SSRF the moment the server has network egress the
  browser doesn't. Blocks loopback, RFC1918 ranges, and `169.254.169.254`
  (the cloud metadata address most SSRF payloads try first). Not a full
  DNS-rebinding defense.
- `app/api/publish/targets/route.ts` (+ `[id]/route.ts`, `[id]/verify/route.ts`)
  — signed-in only, no anonymous path, same reasoning as brand voice: a
  connected CMS credential is meant to be reused across sessions. `POST`
  calls `verify()` **before** `store.create()` — credentials are entered once
  and used later, so a wrong password has to surface at connect time, not
  after an article is already written.
- `components/generator/PublishPanel.tsx` — connect form + connected-sites
  list with re-verify and disconnect, wired into `Studio.tsx` next to
  `BrandVoicePanel`. Ghost shows in the picker as "coming soon" rather than
  being omitted, since the registry already anticipates it.
- `PublishInput` in `types.ts` was narrowed from `{ draft: Draft, ... }` to
  `{ article: { title, markdown }, ... }` before any other code depended on
  the original shape — a connector never needed the draft's `id`/`brief`/`seo`
  fields, and coupling the publish seam to the storage seam's shape would
  have been the wrong seam to premature-generalize.
- `app/api/publish/targets/[id]/publish/route.ts` + `PublishButton.tsx` —
  Task 6. A target/mode picker and a Publish button in `ArticleView`'s
  toolbar next to `ExportBar`, styled to its light "paper" surface rather
  than the rest of the app's dark one.
- `supabase/migrations/0005_document_publications.sql` — the other half of
  Task 4. `documents.publications`, a `jsonb` column keyed by
  `publish_target_id` (not a single `remote_id` column — one draft can be
  published to more than one connected site, and each needs its own remote
  id), same "guarantees valid JSON, not the shape" treatment as
  `brief`/`outline`/`seo` on the same table.
  `lib/store/normalize.ts` repairs it on read the same way it repairs those,
  dropping just the one malformed entry rather than the whole record. `Draft`
  gained a `publications` field across both `DraftStore` implementations
  (`local.ts`, `supabase.ts`) and `newDraft()`. `PublishButton` now sends the
  stored `remoteId` for the selected target on every publish call, so a
  second click on the same target is a real update, not a duplicate — button
  label switches to "Republish" and shows "last published Xm ago" once one
  exists. Autosave picks up the new field the same debounced way it already
  does `seo` — no special-casing needed, it was already generic over "the
  current draft snapshot."
- `articleTitle()` moved out of `ExportBar.tsx` (where it was private) into
  `lib/markdown.ts`, since `PublishButton` needed the same "read the `# `
  line" logic `Studio.tsx` already had for export — the second caller is
  what earned it the move, not done speculatively.
- `lib/publish/ghost.ts` — Task 5, the connector that actually validates the
  seam (per the original estimate's own framing). Auth is a short-lived JWT
  hand-signed with `node:crypto`'s `createHmac` (no JWT dependency added):
  header `{alg: "HS256", kid: <key id>}`, payload `{iat, exp: iat+300,
  aud: "/admin/"}`, HS256 over `header.payload` with the key's hex secret.
  `publish()` posts `?source=html` (Ghost converts HTML to its own Lexical
  format itself — no blocks converter needed here the way WordPress needed
  one). Republish is one call heavier than WordPress's: Ghost's update
  contract requires the post's current `updated_at` on every `PUT` as an
  optimistic-concurrency check, so an update does a `GET` first. `verify()`
  hits `/ghost/api/admin/users/me/`. `PublishPanel`'s connect form now
  branches per provider — Ghost has no username field (the Admin API Key is
  self-contained `id:secret`), so the field hides rather than being sent
  empty and unexplained.

**Bug the build caught, not review**: `PublishPanel.tsx` and `Studio.tsx`
first imported provider types from the `lib/publish` barrel (`index.ts`),
which also re-exports `route-auth.ts` → `next/headers` and the credentials
store. `next build` failed with a Client Component pulling in a
server-only module — the same class of mistake `lib/brand-voice/store.ts`'s
lack of a barrel avoids by construction. Fixed by importing
`lib/publish/types` directly from both client components, matching how
`BrandVoicePanel.tsx` imports `BrandVoice` straight from
`lib/brand-voice/store` rather than through an index file.

#### Verification pass — against a real local Postgres

`npx supabase db reset --local` applied all five migrations
(`0001`–`0005`) to a fresh local Postgres from scratch — the same "reads
fine" trap Phase 2 and B1 both hit before, so this got run rather than
assumed. `0005_document_publications.sql` was applied a second time via
`npx supabase migration up --local` on top of already-seeded data, to prove
the additive path (existing rows getting the new column via its default)
works too, not just a from-scratch reset.

`scripts/verify-publish-targets-rls.mjs` — 13 assertions with two real
users, split into the two things actually protecting this table: the
privilege layer (**no grant to `authenticated` at all** — both a
signed-in-as-owner client and a signed-in-as-someone-else client get denied
insert/select, same as an anonymous client) and the application layer (the
service role client, scoped by explicit `.eq("user_id", …)` the way
`lib/publish/store.ts` does it, actually isolates one user's row from
another's — cross-user delete is a no-op, the owner's own delete works, the
`updated_at` trigger fires, cascade-on-user-delete removes the row). Also
confirms the stored `secret_ciphertext` never contains the plaintext secret.
`scripts/verify-rls.mjs` (documents) and `verify-brand-voice-rls.mjs`
re-run clean both times — 14/14 and 13/13, no regression from either the
reset or the additive migration.

`documents.publications` itself was inserted and read back against the real
local Postgres (nested object, not a flat value) — content round-trips
correctly (jsonb reorders keys, which is expected and not a bug, so the
check compares values, not raw string equality — the same caveat
`verify-brand-voice-rls.mjs` already notes for `profile`), and a row
inserted without the column at all correctly gets the `'{}'::jsonb` default,
which is what makes every draft written before this migration existed still
load cleanly.

`lib/publish/gutenberg.ts` was smoke-tested directly (Node's native TS
stripping, `node file.ts`, not compiled through the app) against a sample
covering every mapped block type — real `marked` tokenization, real output,
not a hand-traced read-through. `lib/publish/ghost.ts`'s JWT signing got the
same treatment: the header/payload shape, the `aud`/`exp` values, and the
HS256 signature were independently recomputed and compared against the
function's own output — not just read against Ghost's docs. `pnpm lint`,
`tsc --noEmit`, and `pnpm build` all pass, including route-typegen for the
three new dynamic segments.

**Not verified**: `verify()`/`publish()` against a real WordPress or Ghost
site (no test site available this pass for either — the REST API shapes
were followed from each platform's own documentation, not exercised against
a live install), and the browser click path through
`PublishPanel`/`PublishButton`/republish (same gap `BrandVoicePanel` has —
the API and storage layers were verified directly instead, which is where
the real bugs have lived in every phase so far).

#### C — Public API — **all seven tasks built and verified (key management, bearer auth, job queue, all three `/v1/*` routes, SSE streaming, idempotency keys, OpenAPI spec + docs page + Postman collection)**

Scoped deliberately: `docs/growth-directions.md` calls Task 3 (jobs table +
QStash) the piece that "shapes everything" for this direction, and it needs
an external service (Upstash QStash) this pass had no credentials for. Built
the two tasks that don't depend on it — everything an actual `/v1/*` route
(Task 4, not built) will need to authenticate against once it exists.

- `supabase/migrations/0006_api_keys.sql` — same "no grant to `authenticated`
  at all" shape as `publish_targets`, for a related but distinct reason:
  `key_hash` is the point of the table, and there's no browser-side reason to
  read even a hash back. Scoped to `user_id`, not `workspace_id`, for the
  same reason `brand_voices` is — repeated here rather than re-litigated.
  `key_hash` gets a **unique index**: it's the column the auth path looks up
  by on every request across all users, not just a per-owner list.
- `lib/api-keys/crypto.ts` — `blw_live_<24 random bytes, base64url>`. Only
  the first 8 characters of the secret are ever stored in the clear (as
  `prefix`, for identifying a key in a list); the rest exists only as a
  SHA-256 hash. Deliberately one-way, unlike `publish_targets`' AES-GCM
  encryption — this app never needs the plaintext key back after issuing it,
  only to check whether a presented key matches, which a hash comparison
  already answers, and a hash needs no `CREDENTIALS_ENCRYPTION_KEY`-style
  server secret to exist at all.
- `lib/api-keys/store.ts` — `list`/`create`/`revoke`, all `user_id`-scoped
  like `lib/publish/store.ts`. Plus `resolveApiKey()`, a free function rather
  than a store method: it looks up by hash *across every user*, because
  that's the whole point — auth doesn't know the user until the key
  resolves one. Revoke sets `revoked_at`, never deletes, so usage history
  and "what could a leaked key have done, and until when" both survive.
- `lib/rate-limit.ts` — `checkRateLimit()` gained an optional `identifier`
  override (defaults to the existing IP-based behavior, so every existing
  caller is unaffected). API-key quota is keyed by the key's own id, not the
  caller's IP — the entire point of an API key is working from any IP, so an
  IP-keyed limit would be trivially bypassed by rotating IPs, and a
  legitimate shared IP (several integrations behind one NAT/proxy) would
  wrongly share one budget.
- `lib/api-keys/auth.ts` — `apiKeyGuard()`, the middleware Task 4's `/v1/*`
  routes will call first, the same way every UI generation route starts at
  `guard()`. Error shape is `{ error: { code, message } }`, not `guard()`'s
  `{ error: string }` — `docs/growth-directions.md`'s own "API surface
  rules" ask for a stable machine-readable `code` on a surface other
  people's code parses, which the UI's own routes never needed.
- `app/api/keys/` + `ApiKeysPanel.tsx` — the key-management dashboard (Task
  1's other half), session-cookie-authenticated (`requireApiKeyManagementUser`,
  same shape as `requirePublishUser`) — **not** to be confused with
  `apiKeyGuard`, which authenticates the public API itself with a bearer
  key. The plaintext secret is returned once, at creation, in the `POST`
  response body only — there is no endpoint that can produce it again.
- `app/api/v1/outlines/route.ts` — Task 4's first route, and the only one of
  the three (`/v1/outlines`, `/v1/articles`, `/v1/jobs/:id`) that doesn't
  need Task 3's job queue: `docs/growth-directions.md` calls out outline
  generation as cheap enough to "fit comfortably inside a request," so this
  stays a plain synchronous POST rather than the 202-and-poll shape
  `/v1/articles` will need. Body is a `Brief` (`lib/ai/schemas.ts`) sent
  directly — identical to what the internal `/api/outline` route takes, so
  one outline prompt/schema pair serves both surfaces with nothing to keep
  in sync. Uses `generateObject`, not `streamObject`: a public API client
  wants one JSON response, not a token stream tied to a browser session.
  Error shape follows `apiKeyGuard`'s `{ error: { code, message } }`
  convention throughout, including a `generation_failed` (502) branch that
  swallows the provider's own error text — `docs/growth-directions.md`'s API
  surface rules call out verbatim provider errors by name as something to
  never leak, since they change without notice and can contain prompt text.
  Deliberately does **not** call `lib/quota.ts`'s `recordUsage()` — that
  writes to `generation_events`, which is what `/api/outline`'s per-user *UI*
  quota counts against, and `apiKeyGuard`'s own doc comment already commits
  to keeping the API-key budget and the signed-in browser budget from
  sharing a counter in either direction.

#### Verification pass — against a real local Postgres

`npx supabase migration up --local` applied `0006_api_keys.sql` on top of
the existing local stack (documents/brand_voices/publish_targets data left
in place). `scripts/verify-api-keys-rls.mjs` — new, 14 assertions with two
real users: the same two-layer split as `publish_targets`' script (no grant
to `authenticated` at all, including a second signed-in identity, plus
anonymous; then user-scoped isolation entirely on the service-role client —
cross-user revoke is a no-op, the owner's own revoke works, a
double-revoke doesn't clobber the original `revoked_at`, cascade-on-delete
removes the row). Also exercises the exact query shapes the app's own code
uses rather than approximations: the `key_hash` unique index rejecting a
duplicate, `resolveApiKey()`'s own lookup finding the right user for a valid
key and correctly failing to find a revoked one. `scripts/verify-rls.mjs`,
`verify-brand-voice-rls.mjs` and `verify-publish-targets-rls.mjs` all
re-run clean afterward — 14/14, 13/13, 13/13, no regression.

The Bearer-header regex `apiKeyGuard()` parses with was exercised directly
against a table of real inputs (correct scheme, wrong scheme, lowercase
scheme, missing header, extra whitespace, a malformed multi-word token) —
every case resolved the way the auth logic depends on it resolving,
including safely rejecting rather than partially matching a malformed
header. `pnpm lint`, `tsc --noEmit`, and `pnpm build` all pass, including
route-typegen for the two new dynamic/list routes.

**Not verified** as of the pass above: an actual authenticated HTTP round
trip through `/api/keys` with a real session cookie (same class of gap every
other phase's UI click-path has), and `apiKeyGuard()` had never been
exercised against a real incoming request, only the table of header strings.
The second gap is closed by the pass below.

#### Verification pass — `POST /v1/outlines` against a real dev server and a real model call

Unlike every other verification pass so far, this one ran through the actual
HTTP stack rather than calling library functions directly — `apiKeyGuard()`
had specifically never been exercised end-to-end, and this is the route that
finally does it. `npx supabase db reset --local` applied all six migrations
to a fresh Postgres, `pnpm dev` ran for real, and a new
`scripts/verify-outlines-v1.mjs` drove `fetch()` against
`http://localhost:3000/api/v1/outlines` with a real user and a real
`api_keys` row created through the admin client — 7 assertions, all passing:

- No `Authorization` header → `401` with `error.code === "unauthorized"`.
- Malformed scheme (`Basic ...` instead of `Bearer ...`) → `401`.
- Well-formed but unresolvable key → `401`, same code, no distinction from
  the case above — not leaking whether a key format is merely wrong versus
  a real key that's been revoked or never existed.
- Valid key, brief failing `BriefSchema` (topic too short) → `400` with
  `error.code === "invalid_request"` and a populated `issues` array.
- Valid key, valid brief → `200`, response body's `outline.title` and
  `outline.sections` (4-7 items, matching `OutlineSchema`) came from a real
  `generateObject` call against the Gemini key in `.env.local` — not a
  mock. `X-RateLimit-Limit`/`X-RateLimit-Remaining` present on the response.
- Key revoked mid-script (`admin.from("api_keys").update({ revoked_at })`)
  → next call with the same bearer token → `401` — `resolveApiKey()`'s
  `is("revoked_at", null)` filter confirmed live, not just read.

`scripts/verify-rls.mjs`, `verify-brand-voice-rls.mjs`,
`verify-publish-targets-rls.mjs` and `verify-api-keys-rls.mjs` all re-run
clean after the reset — 14/14, 13/13, 13/13, 14/14, no regression from
adding the route. `pnpm lint` and `pnpm build` pass, `/api/v1/outlines`
shows in the build's route table as a dynamic function.

**Not verified**: `/api/keys`'s own session-cookie round trip (unchanged gap
from the pass above), and `/v1/articles` / `/v1/jobs/:id` — don't exist yet,
blocked on Task 3/QStash as noted at the top of this file.

#### Task 3 (job queue) + the rest of Task 4 — **built and verified end to end, including a real QStash round trip**

Picked up 2026-08-21 once the user supplied real Upstash QStash credentials
(`QSTASH_URL`/`QSTASH_TOKEN`/`QSTASH_CURRENT_SIGNING_KEY`/
`QSTASH_NEXT_SIGNING_KEY`) in `.env.local`, unblocking exactly the piece
`docs/growth-directions.md` calls "the decision that shapes everything" for
this direction: an article takes 30-60s, too slow for a synchronous public
API response.

- `supabase/migrations/0007_jobs.sql` — same "no grant to `authenticated` at
  all" shape as `api_keys`/`publish_targets`, for the same reason: the public
  API is authenticated by bearer key, not cookie session, so nothing in this
  app ever needs to query `jobs` as the signed-in browser. Stores `brief` +
  `outline` (so the QStash consumer, a separate request with no access to the
  original POST body, has what it needs), `result`/`error` (the same
  `{code, message}` shape `apiKeyGuard` already uses), and `callback_url`.
- `lib/jobs/store.ts` — user-scoped `create`/`get` (the `POST /v1/articles` /
  `GET /v1/jobs/:id` side, same `lib/api-keys/store.ts` shape), plus
  `getJobForProcessing`/`markJobProcessing`/`completeJob`/`failJob`, which are
  deliberately **not** user-scoped — the one exception to this codebase's
  "always filter by `user_id`" rule for a service-role table, justified
  because a job id only ever reaches the QStash consumer through
  `lib/jobs/queue.ts`, called right after the row is created; nothing outside
  this codebase can produce a job id to feed the consumer.
- `lib/jobs/queue.ts` — `enqueueArticleJob()`, a thin `@upstash/qstash`
  `Client.publishJSON` call targeting `app/api/jobs/process` with only
  `{ jobId }` in the body — the consumer re-reads brief/outline from the row,
  so the row stays the single source of truth no matter how many times
  QStash redelivers the message. Deliberately doesn't pass `devMode` or a
  hardcoded `baseUrl`: the SDK reads `QSTASH_DEV` itself, so local testing
  (below) needed no code branch.
- `app/api/jobs/process/route.ts` — the QStash consumer, wrapped in
  `verifySignatureAppRouter` from `@upstash/qstash/nextjs`, which checks the
  `upstash-signature` header before the handler runs at all. Without it this
  route would be an unauthenticated endpoint that generates a full article
  for anyone who POSTs to it, on this app's own model budget. Uses
  `generateText` (not `streamText` — there's no browser session to stream
  to), and always returns 200 once a job reaches a terminal state, success or
  failure: a generation failure is the job's own terminal state, not a
  delivery failure, and letting QStash retry would just fail again
  identically while spending the model budget a second time. A duplicate
  QStash delivery of an already-`completed`/`failed` job is a no-op, so a
  slow-but-successful first run followed by a redelivered retry can't
  regenerate or overwrite a result the caller may have already read.
- `lib/jobs/callback.ts` — `deliverJobCallback()`, the "webhook callback so
  callers don't have to poll" from `docs/growth-directions.md`. Fire-and-log,
  not fire-and-retry: the caller can always fall back to `GET /v1/jobs/:id`,
  and the consumer already returns 200 to QStash regardless of this outcome,
  so a flaky callback endpoint must never turn into a QStash redelivery.
- `app/api/v1/articles/route.ts` — Task 4's second route. Validates
  `ArticleRequestSchema` (the same brief+outline shape `/api/article` takes)
  plus an optional `callback_url`, run through
  `lib/publish/url-safety.ts`'s `assertPublicHttpUrl` — the same SSRF guard
  `publish_targets`' `site_url` uses, reused here because a caller-supplied
  URL this server will later POST to is exactly the vector that guard exists
  for. Creates the job row, enqueues it, returns `202 { job_id, status:
  "queued" }`. A missing `QSTASH_TOKEN` returns `503 queue_unavailable`
  before ever touching `apiKeyGuard` — a deploy misconfiguration, not a
  caller error, so it's checked alongside the existing
  `generationDisabledReason()` kill-switch check.
- `app/api/v1/jobs/[id]/route.ts` — Task 4's third route. Scoped by the
  calling key's owning user via the same `createJobStore(userId)` shape the
  create side uses — a job id from one user's key is invisible to a
  different user's key, even a valid one, returning `404 not_found` rather
  than leaking that the job exists. `result`/`error` are omitted from the
  response entirely rather than sent as `null` while queued/processing.

**Local QStash testing hit one Windows-only bug, not visible from reading the
code.** `@upstash/qstash`'s `devMode`/`QSTASH_DEV` support downloads and
spawns a local dev-server binary automatically — exactly the "no ngrok
needed" path this pass was built around — but its extraction step shells out
to `tar -xf C:\Users\...`, and Git Bash's `tar` on Windows parses the
`C:\` drive letter as `host:path` remote-tar syntax and fails with `tar:
Cannot connect to C: resolve failed`. Worked around by letting the SDK
download the zip once, then extracting it with PowerShell's `Expand-Archive`
and writing the `.version` file the SDK's own cache check expects by hand —
after that, `ensureBinary()`'s version-match check finds the cached binary
and never calls `tar` again. Not a code change (nothing in this repo shells
out to `tar`); recorded here because the next person hitting `QSTASH_DEV=true`
on Windows will hit the identical failure.

Verified for real, not just built, running `QSTASH_DEV=true pnpm dev` against
a fresh `npx supabase db reset --local` (all seven migrations) and a real
`GEMINI_API_KEY`:

- `scripts/verify-jobs-v1.mjs` — 13 assertions, all passing: `POST
  /v1/articles` rejects no-auth (401) and a missing `outline` (400 with
  `issues`); a `callback_url` pointing at `127.0.0.1` is rejected (400
  `invalid_request`) by the SSRF guard *before* a job row is created; a valid
  request returns `202 { status: "queued", job_id }`; the job is actually
  picked up by the local QStash dev server and delivered to the signed
  consumer (observed `status: "processing"`); it reaches `completed` within
  90s with a real generated article (title, word count, section count
  roughly matching the approved outline — 4 sections requested, 4 written);
  `GET /v1/jobs/:id` rejects no-auth (401), returns `404 not_found` for a
  different user's key requesting the same job id (not a 403 — existence
  isn't leaked), and `404` for a wholly unknown id.
- `scripts/smoke-test-job-callback.mjs` — a direct-import test of
  `deliverJobCallback()` against a real local HTTP server (the same "test the
  real function directly" shape `lib/publish/gutenberg.ts` and
  `lib/publish/ghost.ts` got, needed here because the SSRF guard makes a
  localhost `callback_url` impossible to reach through the actual route): 4
  assertions — a completed payload and a failed payload both round-trip with
  their exact shape (`result`/`error` respectively), a `null` `callback_url`
  is a silent no-op, and an unreachable `callback_url` is swallowed rather
  than thrown, matching the file's own "fire-and-log, not fire-and-retry"
  comment.
- `scripts/verify-rls.mjs`, `verify-brand-voice-rls.mjs`,
  `verify-publish-targets-rls.mjs`, `verify-api-keys-rls.mjs` and
  `verify-outlines-v1.mjs` all re-run clean after the reset — 14/14, 13/13,
  13/13, 14/14, 7/7, no regression from adding the `jobs` table or the two
  new routes.
- `npx tsc --noEmit`, `npm run lint`, and `npm run build` all pass clean;
  `/api/jobs/process`, `/api/v1/articles`, and `/api/v1/jobs/[id]` all show
  in the build's route table as dynamic functions.

**Not verified**: the real Upstash cloud QStash queue (this pass exclusively
used `QSTASH_DEV=true`'s local dev server, per the Windows workaround above —
the signature-verification code path is identical either way, but an actual
cloud round trip, including its network latency and retry behavior, was
never exercised), a real `callback_url` webhook delivered through the actual
`POST /v1/articles` → completed-job path (blocked by the SSRF guard in local
dev, covered instead by the direct smoke test above), and `/api/keys`'s own
session-cookie round trip (unchanged gap, carried forward from the pass
before this one).

#### Tasks 5–6 (SSE streaming, idempotency keys) — **built and verified against a real local Postgres + real model calls**

- `app/api/v1/articles/route.ts` gained a `?stream` branch (Task 5) —
  `streamArticle()`, called before the queue/`qstashConfigured()` check runs
  at all, so a caller that only wants to stream never needs `QSTASH_TOKEN`
  configured. Reuses the exact `streamText` call `app/api/article/route.ts`
  (the internal UI route) already makes — same model tier, same
  `providerCallOptions()` — but frames the output as `text/event-stream`
  instead of a raw text stream, since a public API has callers outside this
  app's own fetch-and-decode client. Three event types: `chunk` (`{ delta }`)
  as text arrives, then exactly one of `done` (`{ result }`, the same
  `JobResult` shape `GET /v1/jobs/:id` returns) or `error`
  (`{ error: { code, message } }`) — never both, never neither. `?stream` and
  `callback_url` are mutually exclusive (400 if both given): one is "push me
  the result later," the other is "I'm holding the connection open."
  `maxDuration` on the route moved from 30 to 60 accordingly.
- `lib/idempotency.ts` + `supabase/migrations/0008_idempotency_keys.sql`
  (Task 6) — `beginIdempotent()`/`finishIdempotent()`/`abandonIdempotent()`,
  wired into `POST /v1/outlines` and the queued (non-`?stream`) branch of
  `POST /v1/articles`. An `Idempotency-Key` header on either route makes a
  retry with the same key + body replay the *original* response (same
  `job_id` for `/v1/articles`, not a second queued job) instead of paying for
  generation again — `docs/growth-directions.md`'s own framing: "timeouts and
  retries are the normal case" at 60s. Deliberately **not** wired into the
  `?stream` branch: there's no response left to replay once tokens have
  already been written to a connection that timed out, and Task 5's own
  premise — a caller willing to hold the connection open — is itself the
  answer for callers who need delivery to survive a retry.
  - Race-safe by construction, not by a check-then-act read: a caller-supplied
    key first gets an `INSERT` (a `'in_progress'` placeholder) racing on a
    `unique (key_id, endpoint, idempotency_key)` index, not a `SELECT` that a
    second concurrent request could slip past. The loser of that race sees a
    `23505` and looks the row up — a `request_hash` mismatch (same key, a
    *different* body) is `422`; a still-`'in_progress'` row (a genuinely
    concurrent retry, the case this all exists for) is `409
    request_in_progress`; a `'completed'` row is replayed. A stale
    `'in_progress'` row (>120s — generous next to every public route's own
    60s ceiling) is reclaimed rather than blocking that key forever, covering
    a handler that crashed between `beginIdempotent` and
    `finish`/`abandonIdempotent`.
  - `finishIdempotent` (persist, replayable) vs. `abandonIdempotent` (delete
    the placeholder) is a deliberate split on every exit path: a 2xx or a
    deterministic 4xx is cached, because replaying it is correct and cheap; a
    502/503 caused by this app's own side (a failed model call, a failed
    enqueue) is abandoned instead, so a retry actually attempts generation
    again rather than replaying a transient failure forever.

Verified against a real local Postgres (`npx supabase start` +
`npx supabase migration up --local`, applying `0008_idempotency_keys.sql`
cleanly on top of the existing seven migrations) and `QSTASH_DEV=true pnpm
dev` with a real `GEMINI_API_KEY`:

- `scripts/verify-v1-idempotency-and-sse.mjs` — new, 13/13 assertions
  passing: `POST /v1/outlines` with an `Idempotency-Key` returns a real
  outline, a retry with the same key + body replays it byte-for-byte (checked
  by a sorted-key deep-equal, not `JSON.stringify` — a jsonb round trip
  reorders object keys, which is Postgres's doing, not a correctness bug), a
  reused key with a *different* body is `422 idempotency_key_reused`, and two
  truly concurrent requests on a fresh key resolve to exactly one `200` and
  one `409 request_in_progress`. `POST /v1/articles` with a key returns `202`
  once, then the identical `job_id` on retry. `POST /v1/articles?stream`
  rejects no-auth (401) and `callback_url` combined with `?stream` (400),
  returns real `text/event-stream` framing, and ends with exactly one
  terminal event — a `done` with the article, or a well-formed `error`.
  - One real finding while writing this script, not a code bug: the initial
    version compared replay bodies with plain `JSON.stringify` equality and
    failed — the *data* was identical, only the key order jsonb returned it
    in differed. Fixed in the script (sorted-key comparison), not the app;
    `response_body`'s actual bytes were never compared before storing, only
    after reading back, so this never touched a real request.
  - The SSE model call itself hit `finishReason: 'other'` (an early stop) on
    one run in this environment, and a separate real `/api/jobs/process`
    generation hit `AI_APICallError: Headers Timeout Error` against
    `generativelanguage.googleapis.com` after 3 retries (13 minutes) on
    another — both the same Gemini-`-latest` early-stop/network flakiness
    §350's studio-refinement entry ("Gemini returns `finishReason: "other"`
    ... partway through") already documents, not something Task 5
    introduced. `streamArticle()`'s job is to report that honestly as an
    `error` frame instead of masking it, which is exactly what it did — the
    verify script asserts the *framing* is correct (exactly one terminal
    event, well-formed either way), not that the model always finishes.
- `npx tsc --noEmit`, `npx eslint`, and `npx next build` all pass clean;
  `/api/v1/articles` still shows as one dynamic route in the build's route
  table (the `?stream` branch is a query param, not a separate file).

**Not verified**: the real Upstash cloud QStash queue for the idempotent
`/v1/articles` path (same `QSTASH_DEV=true` local-dev-server gap Task 3's own
pass carries), and no scheduled cleanup exists yet for
`idempotency_keys` rows older than 24h (noted as an open item in the
migration's own comment — the table has no caller-facing read path, so this
is free to add later without touching route code).

#### Task 7 (OpenAPI spec, docs page, Postman collection) — **built and verified**

`docs/growth-directions.md`'s own instruction for this task — "write the
OpenAPI spec first and generate from it... so the published docs and the
collection can't drift apart" — is the load-bearing design decision here:
one file is the single source of truth, and everything a person actually
reads is generated from it, not hand-duplicated.

- `public/openapi.json` — a hand-authored OpenAPI 3.1 document covering all
  three `/v1/*` routes: full request/response schemas (`Brief`, `Outline`,
  `ArticleRequest`, `Job`, `JobResult`, `BrandVoiceProfile`), every error
  shape this direction's routes actually return (`ErrorBody` +
  named `components.responses` for the ones shared across routes —
  `Unauthorized`, `RateLimited`, `GenerationDisabled`, `IdempotencyKeyReused`,
  `RequestInProgress`, and a combined `InvalidRequest` that covers both
  `invalid_request` and `invalid_idempotency_key`, since both share status
  `400` and OpenAPI can't key two response objects under one status code),
  and the `?stream` branch's SSE framing — documented in prose (three event
  types, an example frame sequence) rather than modeled as a JSON schema,
  since OpenAPI has no native representation for an event stream's shape.
  Lives in `public/` (not a source-only `openapi/` directory) specifically so
  it's also reachable at runtime, unbuilt, at `/openapi.json` — the same
  "anything under `public/` is both an importable module and a served file"
  trick this task leans on twice (see the docs page below).
  - Validated against the real schema, not just eyeballed:
    `npx @redocly/cli lint public/openapi.json` — 0 errors (one real one
    caught and fixed: 3.0-era `nullable: true` isn't valid OpenAPI 3.1,
    which uses JSON Schema's `type: ["string","null"]` instead). 3 warnings
    left as-is and expected — this API has no `info.license` to declare, and
    the two `servers` entries are deliberately `localhost`/a placeholder
    domain, since this deployment has no fixed production origin yet.
- `app/docs/api/page.tsx` — a static server component (shows as `○` in the
  build's route table, zero client JS) that imports `public/openapi.json`
  directly and renders every endpoint from it: method, path, summary,
  parameters, request/response examples, all pulled from the spec object
  rather than retyped. A small local markdown-lite renderer (`Prose`,
  `renderInline` — bold + inline code + one fenced-code-block case, the only
  three shapes this spec's own prose actually uses) handles the
  `description` strings without reaching for `components/Markdown.tsx`,
  which is a client component built for streaming article bodies on the
  paper surface, not static reference prose in the site's own dark/light
  theme. The error-code reference table at the bottom is the one part
  that's hand-curated rather than derived — the spec's own error responses
  are scattered across per-operation `$ref`s and inline `502`s, the right
  shape for "what can *this route* return," not "what does *this code*
  mean" (a flat table a caller's error handler is actually written
  against).
  - One real bug caught by `next build`, not by review: `GET /v1/jobs/{id}`'s
    `id` path parameter has no `description` in the spec (optional per
    OpenAPI itself), and the page's renderer assumed every parameter had
    one — `text.split` on `undefined` failed the static-export prerender.
    Fixed both ways: added the missing description, and made the page's own
    `OpenApiParameter` type and renderer treat `description` as optional,
    since a future parameter shipping without one shouldn't be able to
    break the build again.
  - Wired into the rest of the site the way every other page is: an
    `apiDocs` namespace in `messages/en.json` for the page's own chrome
    copy (headings, the auth/rate-limit/idempotency summary cards) via
    `getTranslations`/`t.rich` — the same pattern `app/app/usage/page.tsx`
    uses — and a `docs` entry in `Navbar.tsx`'s `NAV_LINKS`. The
    spec-derived content itself (endpoint descriptions, schemas, examples)
    deliberately does **not** go through `next-intl`: it's reference data
    generated from `public/openapi.json`, the same way an AI-generated
    article body is data rather than UI chrome.
- `scripts/build-postman-collection.py` + `docs/postman/outline-public-api.postman_collection.json`
  (also copied to `public/outline-public-api.postman_collection.json` for
  the docs page's download link, same "importable and servable" shape as
  the spec above) — built with the repo's `postman-api-docs` skill. Every
  request/response JSON body embedded in the collection is read out of
  `public/openapi.json` programmatically (`resolve()` follows the same
  `$ref` shape the docs page's own resolver does), not retyped, so the two
  can't independently drift the way `docs/growth-directions.md` warns
  about. Bilingual VI/EN throughout the request descriptions, per the
  skill's own template — a deliberate difference from the docs page's
  English-only chrome, since `i18n/request.ts`'s single-fixed-locale
  decision is about *this app's UI*, not about a downloadable reference
  artifact aimed at a wider audience than the current single-locale site.
  `POST /v1/articles`'s two response modes got two separate Postman items
  (`Xếp hàng bài viết — Queue article` / `Stream bài viết (SSE) — Stream
  article (SSE)`) rather than one, since they're different request shapes
  (`callback_url` vs. `?stream`) with materially different response
  handling in Postman's own UI (JSON body vs. a raw SSE text stream).
  - Validated against the official schema, not just "it round-trips":
    `python3 -c "...jsonschema.Draft4Validator(schema).iter_errors(data)..."`
    against `https://schema.getpostman.com/json/collection/v2.1.0/collection.json`
    — 0 errors. (`npx ajv-cli` was tried first and failed for an unrelated
    reason — Postman's schema is itself Draft-04, which the installed ajv
    major version no longer bundles a meta-schema for by default — so this
    fell back to Python's `jsonschema`, which still validates Draft-04
    natively.)

`npx tsc --noEmit`, `npx eslint .`, and `npx next build` all pass clean —
`/docs/api` shows as a static (`○`) route. The docs page was also visually
checked in a real browser (Claude-in-Chrome), light and dark theme both, not
just built: endpoint cards, the bullet-listed `?stream` vs. queued
explanation, wide JSON code blocks scrolling inside their own container
instead of the page, and the error table all render as designed in both
themes.

**Not verified**: an actual import of `outline-public-api.postman_collection.json`
into a running Postman client (the schema validation above proves the file
is well-formed Postman v2.1, not that Postman's own UI renders every
markdown section the way intended), and the "production" server entry in
`public/openapi.json` is a placeholder — this deployment has no fixed
production origin yet to put there for real.

#### D — Repurpose — **built, verified against a real model call**

First of the three directions in `docs/growth-directions-ii.md`, picked up
2026-08-20 in the order that document recommends (cheapest, no schema
change, no dependency on anything else). E and F from the same document are
still just the plan.

- `lib/ai/schemas.ts` — `REPURPOSE_CHANNELS` (`x-thread`/`linkedin`/
  `facebook`/`email-teaser`), `RepurposeRequestSchema`, and
  `RepurposeResultSchema` with one optional field per channel.
- `lib/ai/prompts.ts` — `repurposeSystemPrompt()`/`repurposeUserPrompt()`,
  folding in `brandVoiceContext()` through the existing `briefContext()`
  the same free way B1 did for every other route.
- `app/api/repurpose/route.ts` — same shape of call as `/api/seo`:
  `generateObject` on the "fast" tier, one call covers every requested
  channel rather than one call per channel.
- `components/generator/RepurposePanel.tsx` — checkboxes for the four
  channels (all selected by default), a result card per channel with its
  own copy button, using `Panel` from the Studio UI refinement. Wired into
  `Studio.tsx` next to `SeoPanel`, same `step === "article"` gating. Not
  persisted to the draft on purpose — see the doc's own "Decisions" note:
  regenerating is one cheap fast-tier call, cheaper than a schema migration
  for v1.

**Bug found and fixed during verification, not visible from reading the
code.** The first version gave the model one schema with every field
optional and told it in the system prompt to "fill only the requested
keys." A real call asking for `linkedin` + `email-teaser` came back with an
unrequested `xThread` present and the requested `emailTeaser` silently
missing — a prompt is a request, not a constraint, and the model followed
neither instruction reliably. Fixed by building the schema per request
instead: `repurposeResponseSchema(channels)` (`lib/ai/schemas.ts`) uses
Zod's `.pick()` + `.required()` to hand the model a schema containing
*only* the requested fields, all required, so it can neither emit a field
it was never offered nor omit one that has no way to be marked absent. Two
follow-up calls with the fixed schema — one 2-channel, one all 4 — both
returned exactly the requested keys.

Verified: `npx tsc --noEmit`, `npm run lint`, `npm run build` all pass
clean. `npm run dev` on a real Gemini key (`.env.local`'s `AI_PROVIDER=
google`), `POST /api/repurpose` called directly with a real brief and a
real ~200-word article: confirmed correct field selection at 2 channels and
at all 4, output respecting the schema's length caps, no repeated sentences
across channels, no restated-title openings.

**Not verified**: the UI panel itself through a browser — this pass, like
the Studio UI refinement before it, ran without the Claude-in-Chrome
extension connected, so `RepurposePanel`'s checkboxes, copy buttons, and
layout were reviewed by reading the component, not clicked through live.

#### F, v1 — Usage dashboard — **built, verified against a real Postgres and a real browser session**

Second of `docs/growth-directions-ii.md`'s directions, same day. Deviates
from that document's own mechanics section in one deliberate way: the plan
described a client-fetched `/api/usage` route feeding a client-rendered
page, matching how `Studio.tsx` reads other signed-in-only data. Built
instead as a **server component reading Supabase directly** — `/app/usage`
has no client state to keep in sync and nothing else to reuse the read from
yet, so a route existing purely to shuttle JSON between two halves of the
same request would have been the abstraction this project's own comments
elsewhere warn against adding before it's shared twice.

- `lib/usage.ts` — `loadUsageSummary(userId)` queries `generation_events`
  (written since Phase 2 by `lib/quota.ts`'s `recordUsage()`; nothing new
  written here) for the last 30 days, and `summarizeGenerationEvents()`
  builds zero-filled day buckets (UTC calendar days — a known v1
  simplification, not a bug: fixing it needs a visitor timezone the request
  doesn't carry) plus a kind breakdown sorted by count. The two are
  deliberately separate functions: the aggregation is pure and testable
  standalone, the fetch needs a request context (`serverSupabase()` reads
  cookies) that only Next itself can provide.
- `app/app/usage/page.tsx` — plain server component, zero "use client".
  `DayChart` renders 30 SVG bars server-side with no client JS at all —
  nothing in it is interactive, so a client boundary would only have cost,
  never bought anything.
- `components/auth/AuthPanel.tsx` — one link, "Usage", next to "Sign out"
  in the signed-in state. The only discoverability path; no nav-bar entry,
  to avoid cluttering the marketing nav with a link anonymous visitors can't
  use.
- `scripts/verify-usage.mjs` — new verify script, same shape as the
  existing `verify-*-rls.mjs` scripts. Deliberately does **not** import
  `summarizeGenerationEvents` from `lib/usage.ts`: that file imports
  `@/lib/supabase/server`, which only resolves under Next's own bundler, so
  every script in this directory keeps itself self-contained instead (a
  short duplicated copy, with a comment pointing back to keep the two in
  sync). RLS on `generation_events` isn't re-verified here — that's already
  `scripts/verify-rls.mjs`'s job, unchanged by this feature; this script is
  about the aggregation math specifically.

**Two bugs found during verification, neither visible from reading the code:**

1. **The verify script's own first assertion was wrong**, not the app: it
   asserted the oldest 30-day bucket would be empty, when the test had
   deliberately seeded a row exactly 29 days old — that row correctly
   landed in the oldest bucket, and the *assertion* was checking for the
   opposite of what the test itself set up. Caught by reading the actual
   failure output rather than trusting a red/green result at face value;
   fixed by asserting the real seeded positions (oldest bucket, today,
   5-days-ago, and one untouched day in between) instead of a guess.
2. **A real hydration-mismatch bug in `DayChart`**, reproducing on
   *every* load, not intermittently — caught only by actually driving a
   signed-in session through a real browser (magic-link sign-in via local
   Supabase's Mailpit, not simulated). Each bar's `<title>` tooltip was
   written as multiple JSX expression children across several source
   lines (`{day.date}: {day.count} generation{...}`) — harmless inside
   regular HTML, where whitespace collapses, but SVG text content is
   whitespace-significant, and the server and client SVG serializers
   disagreed on the whitespace the line breaks introduced. First suspected
   (wrongly) to be a `Date.now()` timing race from Next 16's new instant-navigation
   prefetching — `node_modules/next/dist/docs/01-app/02-guides/instant-navigation.md`
   was read looking for exactly that, per this repo's own `AGENTS.md`
   instruction to check version-specific docs before assuming
   training-data behavior still holds — but the project doesn't have
   `cacheComponents` enabled, so that feature isn't even active here; the
   server log showed one real render per request, and raw SSR HTML fetched
   directly always contained the correct value, which ruled out a timing
   race and pointed at serialization instead. Fixed by collapsing each
   tooltip to one pre-computed string (`` `${day.date}: ${day.count}
   generation${...}` ``) passed as a single `<title>` child — confirmed
   clean across three consecutive real page loads afterward, with zero
   console errors.

Verified: `npx tsc --noEmit`, `npm run lint`, `npm run build` all pass
clean. `npx supabase db reset --local` against a real local Postgres, then
`node scripts/verify-usage.mjs` — 10/10 assertions passing, including the
30-day window boundary (a row exactly 29 days old included, one exactly 40
days old excluded) and zero-fill correctness on an untouched day. Full
magic-link round trip through a real signed-in browser session (Mailpit
capturing the real email, not an admin-generated shortcut — an
admin-generated link turned out to produce an implicit-flow token this
app's PKCE-based `/auth/callback` can't consume, which is itself worth
knowing rather than assuming next time a script needs a throwaway signed-in
session): `/app/usage` correctly showed "Sign in to see usage" signed out,
then the real seeded chart and kind breakdown signed in, in both dark and
light theme, with the hydration bug above caught and fixed in the process.
Re-verified afterward against `next build && next start` (real production
mode, not dev) with a second real magic-link sign-in through Mailpit — same
clean result, zero console errors on repeated loads, same correct chart and
kind breakdown.

**Not built yet**: the per-API-key extension (v1.1) and token/cost estimate
(v2) from `docs/growth-directions-ii.md` remain unbuilt, as planned.

#### i18n infrastructure + brand redesign — **built, verified**

Two asks done together (2026-08-20). Not a phase from the original plan —
a cross-cutting pass across what Phases 1–4 had already built, same
category as the "Site-wide UI pass" and "Studio UI refinement" above.

- **i18n (`next-intl`), English-only, message-catalog architecture —
  deliberately *not* `/[locale]/` URL routing.** The site is 100% English
  today, so the two viable shapes were: (a) full `app/[locale]/` routing
  now, which means merging `next-intl`'s middleware into `proxy.ts`'s
  Supabase session-refresh logic — the exact area Phase 2's verification
  pass above already found one real origin/redirect bug in — for zero
  visible benefit with one locale; or (b) messages-only now, add routing as
  its own focused pass whenever a second locale is actually confirmed.
  Chose (b). `i18n/request.ts` fixes `locale: "en"` and carries the full
  reasoning in its own comment (including *why* — this note is what that
  comment points back to). `messages/en.json` holds ~350 strings across
  ~30 files (every component under `components/generator/*`, the landing
  page and `lib/landing/content.ts`, Navbar, auth, chat widget, usage
  dashboard, and the server-side error strings in `lib/guard.ts` /
  `lib/ai/provider.ts` / the publish and lead routes). Consolidated four
  duplicated hand-rolled `timeAgo`/`relativeTime` functions
  (`PublishButton`, `PublishPanel`, `ApiKeysPanel`, `DraftList`) into one
  `lib/hooks/useRelativeTime.ts` wrapping `next-intl`'s formatter in the
  process. Deliberately left untranslated: `/api/v1/outlines`'s own error
  strings (external developer-facing API contract, not a page a browser
  user reads) and `ChatWidget.tsx`'s bilingual EN/VI buying-intent regex
  (reads the *visitor's* message, not UI copy).
  - **Next step, when it's actually needed**: restructure `app/` under
    `app/[locale]/` (`i18n/routing.ts` + `i18n/navigation.ts` per
    `next-intl`'s own App Router convention), merge its middleware into
    `proxy.ts` (the two pieces of logic — Supabase cookie refresh and
    locale negotiation — have to live in one exported `proxy()` function;
    Next only supports one), and re-point `app/sitemap.ts`/`app/robots.ts`
    at the locale list. With `localePrefix: "as-needed"` and `en` as the
    default locale, today's URLs (`/`, `/app`, `/app/usage`) would stay
    unprefixed even after this lands — only a second locale would ever
    show a `/xx/` prefix. Not started.
- **Brand redesign from `.claude/template/palette.pdf`.** The site's whole
  accent identity lived in three hex lines in `app/globals.css`'s `@theme`
  block, so this was a token swap, not a component rewrite. Dark theme
  (default) steps the brand red up to 400/300/800 per the palette's own
  "on dark grounds the base red loses contrast" guidance; light theme gets
  the full-strength 500/200/700 pairing the palette treats as primary.
  Added `--color-success`/`-warning`/`-info` (the palette's signal colors,
  not yet adopted into any specific status indicator — available for the
  next one that needs it) and kept `--color-danger` deliberately separate
  from the brand accent, per the palette's own "one red voice per surface"
  rule. `docs/brand-foundations.md` distills the full palette (swatch
  table, token mapping, Do/Don't) so future UI work doesn't need to reopen
  the PDF; `CLAUDE.md` now points there before any UI change.

Verified: `pnpm lint` and `pnpm build` clean after every batch. Driven
through a real `pnpm dev` on 5678 (the Claude-in-Chrome extension was not
connected this session, so verification was `curl` against the rendered
HTML/CSS rather than a live browser): `/`, `/app`, `/app/usage`,
`robots.txt`, `sitemap.xml` all 200, no raw translation keys leaking into
rendered markup (grepped for `namespace.key`-shaped literal text), and the
compiled CSS confirmed via `grep` — old accent hex (`#e0a33e`) gone, new
brand-red hexes (`#d66466` dark, `#c2141b` light) present. Dev server log
checked clean of runtime errors/warnings across all requests. **Not
verified**: an actual browser render (no live click-through this session —
same tooling gap "Studio UI refinement" above hit), so contrast/legibility
of the new red accent was checked against the palette's own stated AA
ratios, not eyeballed on screen.

---

## 8. Portfolio integration

Once live:
- Case-study entry in `bui-ta-tan-ngoc/src/content/projects/{en,vi}/ai-blog-writer.mdx` — problem, the outline-first decision, the cost architecture, results. Write the *decisions*, not the feature list; that's what reads as senior.
- Link out to the live tool from the hero or featured-projects section.
- A 20-second screen recording of the outline → article flow. Autoplaying muted loop on the case-study card converts far better than a screenshot.

---

## 9. Open risks

- **Vercel Hobby 60s limit** — a long article can approach it. Mitigated by the token cap and by streaming (the response starts immediately; the limit applies to the whole function). If it becomes real, generate section-by-section in separate requests, which the section-addressable design already allows.
- **Vietnamese output quality against OpenAI/Anthropic** — deliberately deprioritized, not forgotten: `.env.local`'s `OPENAI_API_KEY`/`ANTHROPIC_API_KEY` are empty placeholders (only `GEMINI_API_KEY` is real), and both providers require a card on file before issuing a usable key — there's no free-no-card tier to test against the way Gemini's Google AI Studio key was free. Revisit if/when a real key for either shows up in `.env.local`; the swappable provider layer (`AI_PROVIDER` env var, `lib/ai/provider.ts`) means switching to test one is a one-line env change, not a code change.
- **Streaming markdown flicker** — partial markdown (an unclosed ``` fence, a half-written table) renders badly mid-stream. `streamdown` handles this; verify early rather than at the end.
- **Generation output** — resolved. Verified end to end against a real key (Gemini, via a third provider added to the model layer — see below): outline → article → section → SEO all run and produce clean, well-structured Vietnamese. Not yet run against OpenAI or Anthropic keys, so provider-specific prompt tuning is still open.
- **AI SDK v7 API surface** — resolved. Signatures were verified against the installed package (`streamObject`/`streamText`/`toTextStreamResponse`/`useObject`) rather than assumed, since v7 postdates what this plan was written against.

### Verification pass — against a real Gemini key

The only key available was a free Google AI Studio ("Gemini") key, so `lib/ai/provider.ts` gained a third `google` provider (`@ai-sdk/google`) alongside OpenAI and Anthropic — same tier split, same "one file names providers" rule. Two real bugs surfaced immediately, neither visible from reading the code:

1. **The obvious model IDs are dead.** `gemini-2.5-flash` / `-flash-lite` / `-pro` all 404 for this key's account tier ("no longer available to new users"). Switched to Google's `-latest` aliases (`gemini-flash-latest`, `gemini-flash-lite-latest`), which track whatever Google currently serves instead of a snapshot that expires on its own schedule.
2. **Thinking tokens silently ate the output budget.** Both `-latest` aliases think by default, and thinking tokens are drawn from the same `maxOutputTokens` as the answer. Invisible at the article cap (2600) — broke outright at the tight caps (outline/section 900, seo/chat 400): the model spent the whole budget deliberating and got truncated mid self-check, so the client received a fragment of the model's internal checklist instead of content. Fixed with `providerCallOptions()` in the provider layer, spread into all five `generateText`/`streamText`/`generateObject`/`streamObject` calls. `thinkingBudget: 0` (fully off) is rejected outright by the API for both aliases in use; `128`, the documented floor, is accepted and leaves the rest of the cap for the answer.

Verified after the fix: outline, article, section-regenerate and SEO all called for real, producing complete, well-formed Vietnamese output with no truncation or leaked reasoning. Chat widget uses the same fix but wasn't separately re-tested.
