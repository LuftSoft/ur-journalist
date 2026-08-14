import { generateObject } from "ai";
import {
  brandVoiceExtractionSystemPrompt,
  brandVoiceExtractionUserPrompt,
} from "@/lib/ai/prompts";
import { model, providerCallOptions, TOKEN_CAPS } from "@/lib/ai/provider";
import {
  BrandVoiceExtractRequestSchema,
  BrandVoiceProfileSchema,
} from "@/lib/ai/schemas";
import { guard, rateLimitHeaders } from "@/lib/guard";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const checked = await guard(req, BrandVoiceExtractRequestSchema, "brand-voice");
  if (!checked.ok) return checked.response;

  const { object } = await generateObject({
    model: model("fast"),
    schema: BrandVoiceProfileSchema,
    schemaName: "BrandVoiceProfile",
    schemaDescription: "A structured writing-style profile extracted from samples",
    system: brandVoiceExtractionSystemPrompt(),
    prompt: brandVoiceExtractionUserPrompt(checked.data.samples),
    maxOutputTokens: TOKEN_CAPS.brandVoice,
    temperature: 0.3,
    providerOptions: providerCallOptions(),
  });

  return Response.json(object, { headers: rateLimitHeaders(checked.rate) });
}
