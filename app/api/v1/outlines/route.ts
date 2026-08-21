import { generateObject } from "ai";
import { apiKeyGuard, apiKeyRateLimitHeaders } from "@/lib/api-keys/auth";
import { outlineSystemPrompt, outlineUserPrompt } from "@/lib/ai/prompts";
import { generationDisabledReason, model, providerCallOptions, TOKEN_CAPS } from "@/lib/ai/provider";
import { BriefSchema, OutlineSchema } from "@/lib/ai/schemas";

export const runtime = "nodejs";
export const maxDuration = 60;

function json(body: unknown, status: number, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/**
 * Public API — `docs/growth-directions.md` Direction C, Task 4 (first of
 * three routes; `/v1/articles` and `/v1/jobs/:id` still need the QStash job
 * queue from Task 3, not built yet).
 *
 * Outline generation is the one call in this app that's cheap and fast
 * enough to stay synchronous on a public endpoint — "fits comfortably
 * inside a request" is the doc's own framing — so this is a plain
 * request/response, not a job. `/v1/articles` will not be able to do this;
 * a 30-60s article is exactly the case Task 3's job queue exists for.
 *
 * Body is a `Brief` (see lib/ai/schemas.ts) sent directly — the same shape
 * the internal `/api/outline` route takes, kept identical on purpose so the
 * one outline prompt/schema pair serves both surfaces with no translation
 * layer to drift out of sync.
 */
export async function POST(req: Request) {
  const disabled = await generationDisabledReason();
  if (disabled) {
    return json({ error: { code: "generation_disabled", message: disabled } }, 503);
  }

  const auth = await apiKeyGuard(req);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const parsed = BriefSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      {
        error: {
          code: "invalid_request",
          message: "Request body does not match the expected brief shape.",
          issues: parsed.error.issues,
        },
      },
      400,
      apiKeyRateLimitHeaders(auth.rate),
    );
  }

  try {
    const { object: outline } = await generateObject({
      model: model("fast"),
      schema: OutlineSchema,
      schemaName: "ArticleOutline",
      schemaDescription: "A publishable plan for a single article",
      system: outlineSystemPrompt(),
      prompt: outlineUserPrompt(parsed.data),
      maxOutputTokens: TOKEN_CAPS.outline,
      temperature: 0.7,
      providerOptions: providerCallOptions(),
    });

    return json({ outline }, 200, apiKeyRateLimitHeaders(auth.rate));
  } catch {
    // Never leak provider errors verbatim — docs/growth-directions.md's own
    // API surface rules call this out explicitly: they change without
    // notice and sometimes contain prompt text.
    return json(
      {
        error: {
          code: "generation_failed",
          message: "The model failed to produce an outline. Try again.",
        },
      },
      502,
      apiKeyRateLimitHeaders(auth.rate),
    );
  }
}
