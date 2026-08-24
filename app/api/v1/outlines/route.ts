import { generateObject } from "ai";
import { apiKeyGuard, apiKeyRateLimitHeaders } from "@/lib/api-keys/auth";
import { outlineSystemPrompt, outlineUserPrompt } from "@/lib/ai/prompts";
import { generationDisabledReason, model, providerCallOptions, TOKEN_CAPS } from "@/lib/ai/provider";
import { BriefSchema, OutlineSchema } from "@/lib/ai/schemas";
import { abandonIdempotent, beginIdempotent, finishIdempotent } from "@/lib/idempotency";

const ENDPOINT = "POST /v1/outlines";

export const runtime = "nodejs";
export const maxDuration = 60;

function json(body: unknown, status: number, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

// Body is read via req.text() (not req.json()) so beginIdempotent() can hash
// the raw bytes — this parses that same text, tolerating malformed JSON the
// same way req.json().catch(() => null) used to.
function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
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
 *
 * Supports an optional `Idempotency-Key` header (Task 6) — see
 * lib/idempotency.ts. A retried request with the same key and body replays
 * the original response instead of paying for a second model call.
 */
export async function POST(req: Request) {
  const disabled = await generationDisabledReason();
  if (disabled) {
    return json({ error: { code: "generation_disabled", message: disabled } }, 503);
  }

  const auth = await apiKeyGuard(req);
  if (!auth.ok) return auth.response;

  const rateHeaders = apiKeyRateLimitHeaders(auth.rate);
  const rawBody = await req.text();

  const idem = await beginIdempotent({
    keyId: auth.keyId,
    endpoint: ENDPOINT,
    idempotencyKey: req.headers.get("idempotency-key"),
    rawBody,
  });
  if (idem.mode === "conflict") return idem.response;
  if (idem.mode === "replay") return json(idem.body, idem.status, rateHeaders);
  const recordId = idem.mode === "start" ? idem.recordId : null;

  const body = rawBody ? safeJsonParse(rawBody) : null;
  const parsed = BriefSchema.safeParse(body);
  if (!parsed.success) {
    const status = 400;
    const errorBody = {
      error: {
        code: "invalid_request",
        message: "Request body does not match the expected brief shape.",
        issues: parsed.error.issues,
      },
    };
    // Deterministic given the same body — safe to cache and replay, unlike
    // the 502 branch below.
    if (recordId) await finishIdempotent(recordId, status, errorBody);
    return json(errorBody, status, rateHeaders);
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

    const responseBody = { outline };
    if (recordId) await finishIdempotent(recordId, 200, responseBody);
    return json(responseBody, 200, rateHeaders);
  } catch {
    // Never leak provider errors verbatim — docs/growth-directions.md's own
    // API surface rules call this out explicitly: they change without
    // notice and sometimes contain prompt text.
    //
    // Transient — this app's model call failed, not the caller's request —
    // so the placeholder is abandoned rather than cached: a retry should
    // actually try generation again, not replay a 502 forever.
    if (recordId) await abandonIdempotent(recordId);
    return json(
      {
        error: {
          code: "generation_failed",
          message: "The model failed to produce an outline. Try again.",
        },
      },
      502,
      rateHeaders,
    );
  }
}
