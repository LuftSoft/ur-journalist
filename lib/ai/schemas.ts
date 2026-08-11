import { z } from "zod";

export const TONES = [
  "professional",
  "conversational",
  "technical",
  "persuasive",
  "storytelling",
] as const;

export const LENGTHS = ["short", "medium", "long"] as const;
export const LANGUAGES = ["vi", "en"] as const;

export type Tone = (typeof TONES)[number];
export type Length = (typeof LENGTHS)[number];
export type Language = (typeof LANGUAGES)[number];

/** Target word counts. Kept server-side so the client cannot ask for more. */
export const WORD_TARGETS: Record<Length, string> = {
  short: "500-700",
  medium: "900-1200",
  long: "1400-1800",
};

/**
 * Input caps are deliberately tight. Long pasted text is a cost and
 * prompt-injection vector, not a use case for a topic field.
 */
export const BriefSchema = z.object({
  topic: z.string().trim().min(3).max(200),
  audience: z.string().trim().max(120).default(""),
  tone: z.enum(TONES).default("professional"),
  length: z.enum(LENGTHS).default("medium"),
  language: z.enum(LANGUAGES).default("en"),
  keywords: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
});

export type Brief = z.infer<typeof BriefSchema>;

export const OutlineSectionSchema = z.object({
  heading: z.string().describe("The section heading, written as it will appear"),
  keyPoints: z
    .array(z.string())
    .describe("2-4 concrete points this section must cover"),
});

export const OutlineSchema = z.object({
  title: z.string().describe("A specific, non-generic article title"),
  angle: z
    .string()
    .describe("One sentence stating the article's argument or promise"),
  sections: z.array(OutlineSectionSchema).describe("4-7 sections"),
});

export type Outline = z.infer<typeof OutlineSchema>;
export type OutlineSection = z.infer<typeof OutlineSectionSchema>;

export const ArticleRequestSchema = z.object({
  brief: BriefSchema,
  outline: OutlineSchema,
});

export const SectionRequestSchema = z.object({
  brief: BriefSchema,
  outline: OutlineSchema,
  sectionIndex: z.number().int().min(0).max(20),
});

export const SeoRequestSchema = z.object({
  brief: BriefSchema,
  article: z.string().min(50).max(30_000),
});

export const SeoMetaSchema = z.object({
  metaTitle: z.string().describe("Under 60 characters"),
  metaDescription: z.string().describe("120-155 characters"),
  slug: z.string().describe("lowercase-hyphenated, ASCII only, no diacritics"),
  keywords: z.array(z.string()).describe("5-8 search keywords"),
  socialCaption: z.string().describe("A short post to share this article"),
});

export type SeoMeta = z.infer<typeof SeoMetaSchema>;

export const DEFAULT_BRIEF: Brief = {
  topic: "",
  audience: "",
  tone: "professional",
  length: "medium",
  language: "en",
  keywords: [],
};
