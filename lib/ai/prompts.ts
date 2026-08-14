import type { Brief, BrandVoiceProfile, Language, Outline, VoicePerson } from "./schemas";
import { WORD_TARGETS } from "./schemas";

const LANGUAGE_NAME: Record<Language, string> = {
  vi: "Vietnamese",
  en: "English",
};

const PERSON_DESCRIPTION: Record<VoicePerson, string> = {
  "first-singular": "first person singular (I, my)",
  "first-plural": "first person plural (we, our)",
  second: "second person (you, your)",
  third: "third person (they/it, no direct address)",
};

/**
 * Rendered once and folded into every route that already carries a `Brief`
 * (outline/article/section/seo), so adding brand voice cost nothing beyond
 * this function and the schema field it reads from.
 */
function brandVoiceContext(voice: BrandVoiceProfile | null): string {
  if (!voice) return "";

  const lines = [
    "Brand voice — match this writer's established style as closely as the",
    "topic allows. Treat it as a stronger instruction than generic tone advice.",
    `- Sentence length: mostly ${voice.averageSentenceLength}`,
    `- Point of view: ${PERSON_DESCRIPTION[voice.person]}`,
    `- Formality: ${voice.formality}/5 (1 = very casual, 5 = very formal)`,
  ];
  if (voice.vocabulary.length) {
    lines.push(`- Words and phrases they actually use: ${voice.vocabulary.join(", ")}`);
  }
  if (voice.bannedWords.length) {
    lines.push(`- Never use: ${voice.bannedWords.join(", ")}`);
  }
  if (voice.structuralHabits.length) {
    lines.push(`- Structural habits: ${voice.structuralHabits.join("; ")}`);
  }
  if (voice.exampleOpenings.length) {
    lines.push("- How they open a piece, for calibration only (do not copy):");
    for (const opening of voice.exampleOpenings) lines.push(`  "${opening}"`);
  }
  return lines.join("\n");
}

/**
 * The house style. This is where most of the perceived quality lives — the
 * difference between this tool and every "prompt in, wall of text out" demo is
 * mostly a matter of banning the things that make writing read as machine-made.
 */
const HOUSE_STYLE = `
Write like a knowledgeable human, not like a content mill.

Hard rules:
- No filler openings. Never start with "In today's fast-paced world", "In the
  digital age", "As technology evolves", or any variation.
- No throat-clearing. The first sentence carries information.
- Never announce structure ("In this article we will explore..."). Just write it.
- Avoid: delve, leverage, robust, seamless, game-changer, unlock, harness,
  landscape, realm, testament, tapestry, elevate, embark, navigate the.
- No em-dash pileups, no rhetorical question chains, no "It's not just X, it's Y".
- Prefer concrete nouns, real examples, and specific numbers over abstractions.
- Vary sentence length. Some sentences should be short.
- One idea per paragraph, 2-4 sentences each.
- Do not end with a generic "In conclusion" summary. End on a point worth making.
`.trim();

function briefContext(brief: Brief): string {
  const lines = [
    `Topic: ${brief.topic}`,
    `Language: ${LANGUAGE_NAME[brief.language]} — write the entire output in ${LANGUAGE_NAME[brief.language]}.`,
    `Tone: ${brief.tone}`,
  ];
  if (brief.audience) lines.push(`Intended reader: ${brief.audience}`);
  if (brief.keywords.length) {
    lines.push(
      `Work these terms in naturally where they fit; never force them: ${brief.keywords.join(", ")}`,
    );
  }
  const voice = brandVoiceContext(brief.brandVoice);
  if (voice) lines.push("", voice);
  return lines.join("\n");
}

export function outlineSystemPrompt(): string {
  return `You are a senior editor planning an article.

Produce a title, a one-sentence angle, and 4-7 sections. The angle is an
argument or a promise, not a description of the topic.

Each section heading must be specific enough that a reader knows what they will
learn from it. Reject generic headings like "Introduction", "Benefits",
"Challenges", "Conclusion" — replace them with headings that say something.

Key points are notes to the writer: concrete, checkable claims to cover, not
restatements of the heading.

${HOUSE_STYLE}`;
}

export function outlineUserPrompt(brief: Brief): string {
  return `${briefContext(brief)}

Target article length: ${WORD_TARGETS[brief.length]} words, so size the number of
sections accordingly.`;
}

function outlineAsMarkdown(outline: Outline): string {
  return outline.sections
    .map(
      (s, i) =>
        `${i + 1}. ${s.heading}\n${s.keyPoints.map((p) => `   - ${p}`).join("\n")}`,
    )
    .join("\n");
}

export function articleSystemPrompt(brief: Brief): string {
  return `You are writing a finished article in ${LANGUAGE_NAME[brief.language]}.

You are given an approved outline. Follow it exactly: same sections, same order,
same headings. Do not add sections, do not merge them, do not rename headings.

Output format: Markdown only.
- Start with the title as a level-1 heading (# Title).
- Each outline section becomes a level-2 heading (## Heading).
- No preamble before the title, no commentary after the last section.
- Use lists, bold, and code blocks only where they genuinely help.

Target length: ${WORD_TARGETS[brief.length]} words total, distributed sensibly
across the sections.

${HOUSE_STYLE}`;
}

export function articleUserPrompt(brief: Brief, outline: Outline): string {
  return `${briefContext(brief)}

Title: ${outline.title}
Angle: ${outline.angle}

Approved outline:
${outlineAsMarkdown(outline)}`;
}

export function sectionSystemPrompt(brief: Brief): string {
  return `You are rewriting a single section of an existing article, in
${LANGUAGE_NAME[brief.language]}.

Output Markdown for that one section only: its "## Heading" line followed by the
body. No title, no other sections, no commentary, no explanation of what you
changed.

Write a genuinely different take on the same material than an average first
draft would produce — a different opening move, different examples.

${HOUSE_STYLE}`;
}

export function sectionUserPrompt(
  brief: Brief,
  outline: Outline,
  index: number,
): string {
  const section = outline.sections[index];
  const neighbours = outline.sections
    .map((s, i) => `${i === index ? ">>" : "  "} ${s.heading}`)
    .join("\n");

  return `${briefContext(brief)}

Article title: ${outline.title}
Angle: ${outline.angle}

Full outline for context — rewrite only the section marked ">>":
${neighbours}

Section to write: ${section.heading}
Points it must cover:
${section.keyPoints.map((p) => `- ${p}`).join("\n")}`;
}

export function seoSystemPrompt(brief: Brief): string {
  return `You produce SEO metadata for an article.

Write metaTitle, metaDescription and socialCaption in
${LANGUAGE_NAME[brief.language]}. The slug must always be lowercase ASCII with
hyphens and no diacritics, even for Vietnamese articles.

The meta description must read like a reason to click, not like a summary of the
page structure. No keyword stuffing.`;
}

export function seoUserPrompt(brief: Brief, article: string): string {
  // Only the opening matters for metadata, and it keeps the call cheap.
  const excerpt = article.slice(0, 4000);
  return `${briefContext(brief)}

Article:
${excerpt}`;
}

export function brandVoiceExtractionSystemPrompt(): string {
  return `You are a writing analyst. Read the writing samples below — all from
the same author or brand — and extract a structured style profile precise
enough that another writer could imitate the voice convincingly.

Be concrete, not generic:
- "vocabulary" and "bannedWords" must be actual words or short phrases the
  samples repeat, or conspicuously avoid — not generic writing advice.
- "structuralHabits" are observable patterns ("opens with a short anecdote",
  "uses numbered lists for steps", "ends sections with a one-line takeaway"),
  not opinions about quality.
- "exampleOpenings" are short excerpts, close to verbatim, taken from the
  actual opening lines of the samples — not summaries of them.

If the samples disagree with each other, describe the dominant pattern rather
than averaging into something vague.`;
}

export function brandVoiceExtractionUserPrompt(samples: string[]): string {
  return samples
    .map((sample, index) => `--- Sample ${index + 1} ---\n${sample}`)
    .join("\n\n");
}
