import { streamText } from "ai";
import { articleSystemPrompt, articleUserPrompt } from "@/lib/ai/prompts";
import { model, providerCallOptions, TOKEN_CAPS } from "@/lib/ai/provider";
import { ArticleRequestSchema } from "@/lib/ai/schemas";
import { guard, rateLimitHeaders } from "@/lib/guard";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const checked = await guard(req, ArticleRequestSchema, "article");
  if (!checked.ok) return checked.response;

  const { brief, outline } = checked.data;

  const result = streamText({
    model: model("quality"),
    system: articleSystemPrompt(brief),
    prompt: articleUserPrompt(brief, outline),
    maxOutputTokens: TOKEN_CAPS.article,
    temperature: 0.75,
    providerOptions: providerCallOptions(),
  });

  return result.toTextStreamResponse({
    headers: rateLimitHeaders(checked.rate),
  });
}
