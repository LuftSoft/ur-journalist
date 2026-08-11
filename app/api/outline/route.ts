import { streamObject } from "ai";
import { outlineSystemPrompt, outlineUserPrompt } from "@/lib/ai/prompts";
import { model, providerCallOptions, TOKEN_CAPS } from "@/lib/ai/provider";
import { BriefSchema, OutlineSchema } from "@/lib/ai/schemas";
import { guard, rateLimitHeaders } from "@/lib/guard";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const checked = await guard(req, BriefSchema, "outline");
  if (!checked.ok) return checked.response;

  const result = streamObject({
    model: model("fast"),
    schema: OutlineSchema,
    schemaName: "ArticleOutline",
    schemaDescription: "A publishable plan for a single article",
    system: outlineSystemPrompt(),
    prompt: outlineUserPrompt(checked.data),
    maxOutputTokens: TOKEN_CAPS.outline,
    temperature: 0.7,
    providerOptions: providerCallOptions(),
  });

  return result.toTextStreamResponse({
    headers: rateLimitHeaders(checked.rate),
  });
}
