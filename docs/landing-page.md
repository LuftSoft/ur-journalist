# Landing page plan

**Goal**: a marketing page at `/` that sells the tool in about eight seconds, moves the visitor to `/app`, and captures a lead if they're actually shopping for a developer.

**Decisions locked in**
- `/` becomes a pure marketing landing. The tool moves to `/app`.
- A floating chat widget on the landing answers questions and captures leads. It is a sales tool, not a product feature.
- Animation is a first-class requirement, not decoration.

---

## 1. Why the split is worth doing on its own

Right now `/` renders the hero *and* the whole generator. Every visitor who lands to read the pitch downloads the AI SDK, the markdown renderer, and the syntax highlighter before they've decided they care.

Moving the generator to `/app` takes all of that off the landing route: `ai`, `@ai-sdk/react`, `streamdown`, `marked`, `@supabase/*`. The landing becomes a static page whose only client JS is the animation islands and the chat widget.

That is a real performance win, and it is also what makes heavy animation *affordable* — animation and token streaming would otherwise compete for the same main thread.

**Verify it, don't assume it**: `pnpm build` prints per-route First Load JS. Record the number for `/` before and after the split in this file. If `/` is not dramatically smaller afterwards, something is still being imported that shouldn't be.

---

## 2. Routing changes

| From | To | Note |
|---|---|---|
| `app/page.tsx` (hero + Studio) | `app/app/page.tsx` | The tool. Keep the current layout wholesale. |
| — | `app/page.tsx` (new) | Marketing landing. Server Component, statically prerendered. |
| — | `app/api/chat/route.ts` | Chat widget backend. |
| — | `app/sitemap.ts`, `app/robots.ts` | Both routes indexable; `/` is the SEO target. |

Metadata split: `/` gets the marketing title, description, and OG image. `/app` gets its own title and a canonical pointing at itself (it is a real destination, not a duplicate).

Everything in `app/api/*` stays exactly where it is.

---

## 3. Page structure

Eight sections, in this order. The order is the argument — problem, difference, proof, objection-handling, ask.

1. **Hero** — headline, one-line subhead, primary CTA `Try it free →` to `/app`, secondary `See how it works` (anchor). To the right: the looping outline→article animation (§4.1). This animation *is* the pitch; it earns the space.
2. **The difference** — the wall-of-text vs. outline-first comparison, scroll-scrubbed (§4.3). One sentence of copy. The animation carries it.
3. **How it works** — the existing three steps, reused verbatim from the current page. Don't rewrite what already works.
4. **What you get** — feature grid: bilingual VI/EN, SEO metadata, single-section rewrite, Markdown/HTML export, saved drafts. Six cards, icon + one line each.
5. **Who it's for** — three personas (solo founder, agency, in-house marketer). **Not testimonials.** There are no users yet, and inventing quotes is the fastest way to lose a client who checks.
6. **Pricing** — free anonymous tier, higher ceiling when signed in. Honest and short. If there's no paid tier yet, say "free while in beta" rather than inventing plans.
7. **FAQ** — 5 questions, `<details>` elements (no JS, accessible by default): which model, is my content used for training, can I use it commercially, what languages, what happens to my drafts.
8. **Close** — restate the CTA, plus the hire-me line and email that already exist in the footer.

---

## 4. Animation

### Ground rules

These are not stylistic preferences; breaking them is what makes landing pages stutter.

- `transform` and `opacity` only. Never animate layout properties.
- Never `transition: all` — name the properties.
- Everything respects `prefers-reduced-motion`. The reduce block already exists in `app/globals.css`; new animation must sit behind it, not bypass it.
- Every animation must be interruptible and must not block scrolling.
- No animation library unless something genuinely needs spring physics. CSS covers all of the below.

### 4.1 Hero: outline becomes article (loop, ~5s)

The one animation that matters. A stylised panel where:

1. Four outline rows slide in staggered (`translateY(8px)` → `0`, opacity 0 → 1, 90ms apart).
2. A cursor-like accent bar moves down the list — reuse the existing `.streaming-caret` class so the landing and the real app share one visual language.
3. Outline rows shrink to a left rail; paragraph bars fill in on the right, staggered.
4. Hold, fade, repeat.

Pure CSS keyframes on a fixed-size container. Fixed size matters: no layout shift, no CLS.

Do **not** make this a video file. A 5s loop is a few hundred bytes of CSS versus a few hundred KB of video, and it stays sharp at any density.

### 4.2 Section reveals

`translateY(12px)` → `0` with opacity, triggered as each section enters the viewport.

Use native scroll-driven animations:

```css
@supports (animation-timeline: view()) {
  .reveal {
    animation: reveal linear both;
    animation-timeline: view();
    animation-range: entry 10% cover 30%;
  }
}
```

Zero JavaScript, runs off the main thread. **Caveat worth knowing up front**: `animation-timeline` is Chromium and Firefox; Safari support is more recent and you should assume some visitors won't get it. The `@supports` guard means those visitors see the content plainly rather than seeing nothing — which is the correct failure mode. Do not invert this by animating from `opacity: 0` outside the guard, or non-supporting browsers get a blank page.

### 4.3 The comparison scrub

As section 2 scrolls through the viewport, a dense block of grey "text" lines visually reorganises into a clean outline. Scroll-linked via the same `animation-timeline: view()`, with `animation-range` tuned so the transformation completes around the vertical centre.

This is the single most persuasive thing on the page — it shows the product's claim rather than asserting it.

### 4.4 Small touches

- Magnetic pull on the primary CTA (the `MagneticButton` pattern from the portfolio, ~20 lines).
- Feature cards lift 2px on hover, `transform` only.
- Accent underline that wipes in on section headings.

### Performance budget

**Corrected after measuring.** This section originally budgeted "< 40 KB First
Load JS on `/`", which was measuring the wrong thing — a Next 16 + React 19 app
carries roughly 490 KB of uncompressed framework before a single line of app
code. A budget nobody can hit is worse than no budget, so here are the real
numbers.

Measured on a production build, summing every `<script src>` the route pulls
(uncompressed; over the wire with brotli, roughly a third of this):

| Route | Before the split | After |
|---|---|---|
| `/` | 1132 KB | **570 KB** |
| `/app` | — | 1141 KB |

Two changes did it: moving the generator to `/app`, and scoping `SessionProvider`
to an `/app`-only layout so `@supabase/ssr` stops shipping to the landing (that
one was worth 144 KB on its own).

Of the landing's 570 KB, ~490 KB is the React/Next framework baseline and ~80 KB
is everything else including the chat widget. That's the number to defend.

| Metric | Budget |
|---|---|
| Landing JS excluding framework baseline | < 100 KB uncompressed |
| LCP | < 1.5s on a mid-tier phone |
| CLS | 0 — every animated container has a reserved size |

Measure with `node scripts/measure-js.mjs http://127.0.0.1:3100 / /app` against a
`pnpm start` server, and Lighthouse for LCP/CLS. A budget nobody measures is
decoration.

---

## 5. The chat widget

### What it's for

Two jobs, in this order: answer "can this do X?" so the visitor goes to `/app`, and capture an email when someone is shopping for a developer.

There's a third benefit worth being deliberate about: **the widget is itself a demo of the AI work being sold**. A prospective client who asks it something and gets a fast, well-grounded, streaming answer has just seen a work sample. That means its answer quality matters more than its feature count — one thing done crisply beats five done adequately.

### Behaviour

- Floating button, bottom-right, respecting `env(safe-area-inset-*)`.
- Opens a **panel, not a modal**. It must not trap the page or block scrolling — someone reading the pitch with the chat open is the ideal state.
- Answers stream. Reuse `lib/use-text-stream.ts` — it already exists and does exactly this.
- Conversation persists in `sessionStorage` so a reload doesn't wipe it. Versioned key, same as the drafts store.

### Grounding

A single markdown file (`lib/chat/knowledge.md`) covering what the tool does, limits, languages, pricing, privacy, and the services on offer. Injected into the system prompt.

**No vector database.** At a few KB, retrieval adds infrastructure, latency, and a new failure mode to solve a problem that doesn't exist yet. Inline the whole document. Revisit only if the knowledge base outgrows the context budget, which it won't.

### Guardrails

The widget speaks for the business, so:

- Refuses topics unrelated to the tool or the services, politely and briefly.
- Never invents prices, timelines, or capabilities. If the knowledge file doesn't say it, the answer is "I'll get you a real answer — what's your email?"
- Never claims the tool does something it doesn't. The knowledge file is the single source of truth and must be kept honest.

### Lead capture

After the visitor shows buying intent (asks about cost, custom work, or hiring), offer to take an email. Store in a `leads` table (`email`, `message`, `created_at`, `source`). Never demand an email to continue the conversation — gating answers behind a form is how you lose the visitor.

### Cost and abuse

**This is a public LLM endpoint and it is more abusable than the generator**, because chat turns are cheap to spam in a loop. It gets its own tighter limits, not the generator's:

- Reuse `guard()` with `kind: "chat"` — kill switch, quota, and validation come free.
- Separate, lower daily cap per IP (~20 messages).
- `maxOutputTokens` ~400. Nobody needs an essay from a support widget.
- Cap history at ~6 turns; older turns get dropped, not summarised.
- `fast` model tier. Chat should be cheap and quick; this is not where model quality shows.

### Accessibility

- `role="dialog"` with `aria-label`; Escape closes it.
- Focus moves to the input on open and returns to the trigger button on close.
- Streamed replies inside `aria-live="polite"`.
- The trigger is a `<button>` with a real `aria-label`, and the icon inside is `aria-hidden`.

---

## 6. Tasks

| # | Task | Est. |
|---|---|---|
| 1 | Move Studio to `/app`; new empty `/`; verify route JS sizes drop | 2h |
| 2 | Landing sections 1, 3, 4, 7, 8 (static content, no animation yet) | 5h |
| 3 | Hero animation (§4.1) | 4h |
| 4 | Scroll reveals + `@supports` fallback (§4.2) | 2h |
| 5 | Comparison scrub (§4.3) | 4h |
| 6 | Small touches (§4.4) | 2h |
| 7 | `lib/chat/knowledge.md` + `app/api/chat/route.ts` + guard wiring | 3h |
| 8 | Chat widget UI, streaming, sessionStorage, a11y | 6h |
| 9 | Lead capture + `leads` table + intent prompt | 3h |
| 10 | SEO: metadata, OG image, sitemap, robots | 2h |
| 11 | Perf pass against the budget; Lighthouse; reduced-motion check | 3h |

Roughly four focused days.

**Ship criterion**: on a mid-tier Android phone over 4G, the hero is readable and animating within 1.5s, and nothing on the page janks while scrolling top to bottom.

---

## 7. Risks

- **`animation-timeline` support.** Mitigated by the `@supports` guard, but it must be written the safe way round (visible by default, animated as enhancement). Test in Safari specifically.
- **The chat widget is a new spend line.** It will be hit by bots within days of the site ranking. The limits above are the mitigation, and `AI_KILL_SWITCH` already covers the worst case — but note the kill switch currently disables *all* generation. Consider a separate `CHAT_KILL_SWITCH` so the widget can be turned off without taking the product demo down with it.
- **Knowledge file drift.** The widget will confidently state whatever the file says. When the product changes and the file doesn't, the widget lies to prospects. Tie updating it to any change in `/app` behaviour.
- **Two pages, one story.** Landing copy and app copy will drift apart. Keep the three "how it works" steps in one shared module imported by both, rather than copy-pasted.
