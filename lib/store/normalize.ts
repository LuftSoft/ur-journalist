import { z } from "zod";
import {
  BrandVoiceProfileSchema,
  DEFAULT_BRIEF,
  LANGUAGES,
  LENGTHS,
  TONES,
  type Brief,
  type Outline,
  type SeoMeta,
} from "@/lib/ai/schemas";
import type { DocumentPublication } from "./index";

/**
 * Stored drafts are untrusted input.
 *
 * `documents.brief` is a `jsonb` column and localStorage is user-editable, so
 * what comes back is whatever was written — by an older build, by hand, or by a
 * row created outside the app. The stores used to cast it straight to `Brief`,
 * which meant one absent key took the whole studio down: a draft missing
 * `keywords` crashed `TopicForm` on `brief.keywords.join()` the moment it was
 * opened.
 *
 * These schemas repair rather than reject. A draft that fails validation is
 * still someone's writing, so every field falls back to its default instead of
 * throwing the row away — the tighter `BriefSchema` still guards the API
 * routes, which is where malformed input actually costs something.
 */
const StoredBriefSchema = z
  .object({
    topic: z.string().max(200).catch(""),
    audience: z.string().max(120).catch(""),
    tone: z.enum(TONES).catch("professional"),
    length: z.enum(LENGTHS).catch("medium"),
    language: z.enum(LANGUAGES).catch("en"),
    keywords: z.array(z.string()).max(10).catch([]),
    // Absent on any draft saved before brand voice shipped — catch(null)
    // handles both that and a profile that fails validation.
    brandVoice: BrandVoiceProfileSchema.nullable().catch(null),
  })
  .catch(DEFAULT_BRIEF);

const StoredSectionSchema = z
  .object({
    heading: z.string().catch(""),
    keyPoints: z.array(z.string()).catch([]),
  })
  .catch({ heading: "", keyPoints: [] });

const StoredOutlineSchema = z
  .object({
    title: z.string().catch(""),
    angle: z.string().catch(""),
    sections: z.array(StoredSectionSchema).catch([]),
  })
  .nullable()
  .catch(null);

const StoredSeoSchema = z
  .object({
    metaTitle: z.string().catch(""),
    metaDescription: z.string().catch(""),
    slug: z.string().catch(""),
    keywords: z.array(z.string()).catch([]),
    socialCaption: z.string().catch(""),
  })
  .nullable()
  .catch(null);

const StoredPublicationSchema = z.object({
  remoteId: z.string().catch(""),
  url: z.string().catch(""),
  mode: z.enum(["draft", "publish"]).catch("draft"),
  publishedAt: z.number().catch(0),
});

/**
 * Absent on any draft saved before republish tracking shipped — an empty
 * record falls back the same way `keywords` and `brandVoice` do elsewhere in
 * this file rather than crashing whatever reads `draft.publications[id]`.
 * A single malformed entry drops just that key, not the whole record.
 */
const StoredPublicationsSchema = z
  .record(z.string(), StoredPublicationSchema.nullable().catch(null))
  .catch({});

export function normalizePublications(
  value: unknown,
): Record<string, DocumentPublication> {
  const parsed = StoredPublicationsSchema.parse(value ?? {});
  const result: Record<string, DocumentPublication> = {};
  for (const [key, publication] of Object.entries(parsed)) {
    if (publication) result[key] = publication;
  }
  return result;
}

export function normalizeBrief(value: unknown): Brief {
  return StoredBriefSchema.parse(value);
}

export function normalizeOutline(value: unknown): Outline | null {
  // An outline present but empty is indistinguishable from none for every
  // consumer, and `null` is the shape they already branch on.
  const parsed = StoredOutlineSchema.parse(value ?? null);
  return parsed && parsed.sections.length === 0 && !parsed.title
    ? null
    : parsed;
}

export function normalizeSeo(value: unknown): SeoMeta | null {
  return StoredSeoSchema.parse(value ?? null);
}

export function normalizeArticle(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Falls back to now, so a bad timestamp sorts as recent rather than in 1970. */
export function normalizeTimestamp(value: unknown): number {
  const parsed =
    typeof value === "number" ? value : Date.parse(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : Date.now();
}
