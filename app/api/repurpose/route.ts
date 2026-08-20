import { generateObject } from "ai";
import { repurposeSystemPrompt, repurposeUserPrompt } from "@/lib/ai/prompts";
import { model, providerCallOptions, TOKEN_CAPS } from "@/lib/ai/provider";
import { RepurposeRequestSchema, repurposeResponseSchema } from "@/lib/ai/schemas";
import { guard, rateLimitHeaders } from "@/lib/guard";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Direction D (docs/growth-directions-ii.md) — one article turned into
 * copy for other channels. Same shape of call as /api/seo: `generateObject`
 * on the "fast" tier, schema-constrained, no job queue needed.
 *
 * One call covers every requested channel rather than one call per channel.
 * `repurposeResponseSchema(channels)` builds a schema with exactly the
 * requested fields, all required — not the full schema with every field
 * optional. See that function's own comment: a first version relied on the
 * system prompt alone to skip unrequested fields, and a real model call
 * proved that unreliable (it returned an unrequested field and dropped a
 * requested one in the same response).
 */
export async function POST(req: Request) {
  const checked = await guard(req, RepurposeRequestSchema, "repurpose");
  if (!checked.ok) return checked.response;

  const { brief, article, channels } = checked.data;

  const { object } = await generateObject({
    model: model("fast"),
    schema: repurposeResponseSchema(channels),
    schemaName: "RepurposedCopy",
    system: repurposeSystemPrompt(channels),
    prompt: repurposeUserPrompt(brief, article),
    maxOutputTokens: TOKEN_CAPS.repurpose,
    temperature: 0.7,
    providerOptions: providerCallOptions(),
  });

  return Response.json(object, { headers: rateLimitHeaders(checked.rate) });
}
