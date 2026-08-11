import { generateObject } from "ai";
import { seoSystemPrompt, seoUserPrompt } from "@/lib/ai/prompts";
import { model, providerCallOptions, TOKEN_CAPS } from "@/lib/ai/provider";
import { SeoMetaSchema, SeoRequestSchema } from "@/lib/ai/schemas";
import { guard, rateLimitHeaders } from "@/lib/guard";
import { slugify } from "@/lib/markdown";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const checked = await guard(req, SeoRequestSchema, "seo");
  if (!checked.ok) return checked.response;

  const { brief, article } = checked.data;

  const { object } = await generateObject({
    model: model("fast"),
    schema: SeoMetaSchema,
    schemaName: "SeoMeta",
    system: seoSystemPrompt(brief),
    prompt: seoUserPrompt(brief, article),
    maxOutputTokens: TOKEN_CAPS.seo,
    temperature: 0.4,
    providerOptions: providerCallOptions(),
  });

  // Models are unreliable about the "ASCII, no diacritics" slug rule,
  // particularly for Vietnamese. Enforce it here rather than hoping.
  return Response.json(
    { ...object, slug: slugify(object.slug || object.metaTitle) },
    { headers: rateLimitHeaders(checked.rate) },
  );
}
