# Brand foundations — color

Distilled from `.claude/template/palette.pdf` ("Brand Foundations — Color"),
the source of record if this doc and the PDF ever disagree. Read this before
any new or modified UI — see the rule in `CLAUDE.md`.

The mark is red on white. One red base, a tonal ramp around it for tints and
pressed states, a warm neutral set for text and rules, and three signal
colors kept far enough from the brand red that they never read as brand.

## Full specification

| Swatch | Name | Hex | On white | Use |
|---|---|---|---|---|
| ⬛ | Brand Red 500 | `#C2141B` | 6.2:1 | Logo field, primary actions, headline accents |
| ⬛ | Brand Red 700 | `#870D13` | 10.0:1 | Small red text, hover on red, pressed states |
| ⬜ | Brand Red 200 | `#F4CBCC` | 1.5:1 | Tinted fills, table row highlight, badges |
| ⬜ | Paper White | `#FFFFFF` | 1.0:1 | Logo counterform, page ground, text on red |
| ⬛ | Ink | `#1C1A19` | 17.3:1 | Body copy, headings on white |
| ⬛ | Slate 700 | `#4A4644` | 9.3:1 | Secondary text, captions |
| ⬛ | Slate 400 | `#8C8783` | 3.6:1 | Metadata, placeholder text, disabled |
| ⬜ | Slate 200 | `#DCD8D4` | 1.4:1 | Hairline rules, borders, dividers |
| ⬜ | Bone | `#F6F4F1` | 1.1:1 | Alternate page ground, card fill |
| 🟩 | Signal Green | `#2F6D4F` | 6.1:1 | Success, positive delta |
| 🟨 | Signal Amber | `#9A6B14` | 4.7:1 | Warning, pending |
| 🟦 | Signal Blue | `#2C4F82` | 8.2:1 | Information, links in product UI |

Full red ramp (100 → 900), for tints/hovers/pressed states beyond the swatches above:

| 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 |
|---|---|---|---|---|---|---|---|---|
| `#FBEBEB` | `#F4CBCC` | `#E8A0A1` | `#D66466` | `#C2141B` | `#A61017` | `#870D13` | `#65090E` | `#420609` |

## Do

- Keep red to one voice per surface — a field, a rule, or a mark.
- Use the neutrals for structure so red stays the accent that reads first.
- Reserve the signal colors for status only.

## Don't

- Gradient the red, or place it over photography without a mat.
- Pair red with orange or pink signals — they collapse together.
- Set paragraph text in Red 500; use 700 or Ink.
- On dark grounds, don't use the base Red 500 — it loses contrast. Step up
  the ramp to 300/400 (see the token mapping below for why this app's dark
  theme already does this).

## How this maps onto this app's CSS tokens (`app/globals.css`)

This app has a light/dark toggle the palette itself doesn't need to solve —
here's how the mapping resolves that, all in the `@theme` block and its
`:root[data-theme="light"]` override:

| Token | Dark theme (default) | Light theme | Why |
|---|---|---|---|
| `--color-accent` | Red 400 `#D66466` | Red 500 `#C2141B` | Palette: "on dark grounds the base red loses contrast — step up to 300/400." Light is the palette's primary pairing (red on white), so it gets the full-strength base. |
| `--color-accent-soft` | Red 300 `#E8A0A1` (hover) | Red 200 `#F4CBCC` (tinted fills/hovers) | |
| `--color-accent-dim` | Red 800 `#65090E` (pressed) | Red 700 `#870D13` (hover on red, pressed) | |
| `--color-on-accent` | Ink `#1C1A19` | Paper White `#FFFFFF` | Whichever passes AA on that theme's `--color-accent`. |
| `--color-danger` | `#E5675F` (unchanged, both themes) | same | Deliberately **not** brand red — see the "Don't" above and the "one voice per surface" rule. A primary button and a validation message next to it must never both be reading as the same red. |
| `--color-success` / `--color-warning` / `--color-info` | Signal Green / Amber / Blue (unchanged, both themes) | same | Status only, per the palette's own rule. Not yet wired into every status indicator in the app — adopt these instead of a new ad-hoc color the next time one is needed (e.g. a "Verified"/"Connection failed" state). |
| `--color-ink-*` neutral ramp, `--color-paper*` | unchanged | unchanged | The palette document only specifies color, not a full neutral-ramp system — this app's existing ramp already fills that role, and remapping it would be a far larger visual change than "apply the brand." `--color-paper*` (the article's always-light surface) is already conceptually the palette's Paper White/Ink pairing. |

`.prose-paper a` (article body links, on the always-light paper surface) uses
Signal Blue `#2C4F82` directly — the palette's own designated use for "links
in product UI" — rather than the accent token, since paper is independent of
the site theme.
