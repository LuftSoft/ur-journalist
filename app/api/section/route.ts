import { streamText } from "ai";
import { getTranslations } from "next-intl/server";
import { sectionSystemPrompt, sectionUserPrompt } from "@/lib/ai/prompts";
import { model, providerCallOptions, TOKEN_CAPS } from "@/lib/ai/provider";
import { SectionRequestSchema } from "@/lib/ai/schemas";
import { guard, rateLimitHeaders } from "@/lib/guard";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const checked = await guard(req, SectionRequestSchema, "section");
  if (!checked.ok) return checked.response;

  const { brief, outline, sectionIndex } = checked.data;

  if (sectionIndex >= outline.sections.length) {
    const t = await getTranslations({ locale: "en", namespace: "errors" });
    return Response.json({ error: t("unknownSection") }, { status: 400 });
  }

  const result = streamText({
    model: model("quality"),
    system: sectionSystemPrompt(brief),
    prompt: sectionUserPrompt(brief, outline, sectionIndex),
    maxOutputTokens: TOKEN_CAPS.section,
    // Higher than the full-article call: a regenerate that returns near-identical
    // prose is a wasted click.
    temperature: 0.9,
    providerOptions: providerCallOptions(),
  });

  return result.toTextStreamResponse({
    headers: rateLimitHeaders(checked.rate),
  });
}
