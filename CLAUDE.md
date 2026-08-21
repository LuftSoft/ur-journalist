@AGENTS.md

# UI work: brand template

Before writing or changing any UI, read `docs/brand-foundations.md` (distilled
from `.claude/template/palette.pdf`) and use the tokens it documents —
`--color-accent`/`-soft`/`-dim`, `--color-danger`, `--color-success`/
`-warning`/`-info`, `--color-ink-*`, `--color-paper*` — instead of a new
hardcoded color. Follow its Do/Don't rules (one red per surface, never
gradient the red, never pair it with orange/pink, signal colors for status
only — never brand). This keeps every future UI change on the same brand
system instead of drifting per component.
