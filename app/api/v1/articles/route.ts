import { streamText } from "ai";
import { z } from "zod";
import { apiKeyGuard, apiKeyRateLimitHeaders } from "@/lib/api-keys/auth";
import { articleSystemPrompt, articleUserPrompt } from "@/lib/ai/prompts";
import { generationDisabledReason, model, providerCallOptions, TOKEN_CAPS } from "@/lib/ai/provider";
import { ArticleRequestSchema, type Brief, type Outline } from "@/lib/ai/schemas";
import { abandonIdempotent, beginIdempotent, finishIdempotent } from "@/lib/idempotency";
import { enqueueArticleJob, qstashConfigured } from "@/lib/jobs/queue";
import { createJobStore } from "@/lib/jobs/store";
import { articleTitle, readingTimeMinutes, wordCount } from "@/lib/markdown";
import { assertPublicHttpUrl } from "@/lib/publish/url-safety";

export const runtime = "nodejs";
// The queued (202) branch below only validates and enqueues — the 30-60s
// generation itself runs in app/api/jobs/process. The ?stream branch is the
// one exception: docs/growth-directions.md's Task 5 has it generate inline,
// for "clients that can hold a connection", so this needs the same 60s
// ceiling app/api/article/route.ts (the internal equivalent) already runs
// under, not the 30s the queue-only path would otherwise need.
export const maxDuration = 60;

const ENDPOINT = "POST /v1/articles";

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

const ArticlesRequestSchema = ArticleRequestSchema.extend({
  // Optional — "a webhook callback so callers don't have to poll"
  // (docs/growth-directions.md). Capped well above any real webhook URL;
  // this is a sanity bound, not a meaningful security control on its own —
  // assertPublicHttpUrl below is what actually matters.
  callback_url: z.string().url().max(500).optional(),
});

function sse(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * Task 5 (docs/growth-directions.md): the alternative to the 202-and-poll
 * flow below, for a caller willing to hold the connection open instead of
 * managing a job id. Generates inline — same model call
 * app/api/jobs/process makes for a queued job, same app/api/article/route.ts
 * streamText() shape the internal UI uses — and frames it as
 * `text/event-stream` instead of either JSON or a raw text stream, since a
 * public API has callers outside this app's own fetch-and-decode client.
 *
 * Three event types, in order: zero or more `chunk` ({ delta }) as text
 * arrives, then exactly one of `done` ({ result }, the same JobResult shape
 * GET /v1/jobs/:id returns) or `error` ({ error: { code, message } }).
 * No `Idempotency-Key` support here — see the doc comment on POST below for
 * why a live token stream doesn't have a replay to offer.
 */
async function streamArticle(brief: Brief, outline: Outline, rateHeaders: HeadersInit): Promise<Response> {
  const result = streamText({
    model: model("quality"),
    system: articleSystemPrompt(brief),
    prompt: articleUserPrompt(brief, outline),
    maxOutputTokens: TOKEN_CAPS.article,
    temperature: 0.75,
    providerOptions: providerCallOptions(),
  });

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let full = "";
      try {
        for await (const delta of result.textStream) {
          full += delta;
          controller.enqueue(sse("chunk", { delta }));
        }

        const finishReason = await result.finishReason;
        if (finishReason !== "stop") {
          // Same early-stop case app/api/article/route.ts's onFinish only
          // logs — a live stream can tell the caller directly instead.
          console.warn("[v1/articles?stream] stream ended early", { finishReason });
          controller.enqueue(
            sse("error", {
              error: {
                code: "generation_incomplete",
                message: "Generation stopped before finishing. The article above may be cut short.",
              },
            }),
          );
        } else {
          controller.enqueue(
            sse("done", {
              result: {
                markdown: full,
                title: articleTitle(full),
                wordCount: wordCount(full),
                readingTimeMinutes: readingTimeMinutes(full),
              },
            }),
          );
        }
      } catch (err) {
        console.error("[v1/articles?stream] generation failed", err);
        controller.enqueue(
          sse("error", {
            error: { code: "generation_failed", message: "The model failed to produce an article." },
          }),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      ...rateHeaders,
    },
  });
}

/**
 * Public API — Direction C, Task 4's second route, and the first one that
 * needs Task 3's job queue: an article takes 30-60s, too slow for a
 * synchronous response (docs/growth-directions.md calls this out as the
 * decision that "shapes everything" for this whole direction). Returns 202
 * with a job id immediately; the caller polls GET /v1/jobs/:id or supplies
 * `callback_url` to get pushed the result instead.
 *
 * `?stream` switches to Task 5's SSE variant (streamArticle(), above)
 * instead — mutually exclusive with `callback_url`, since one is "push me
 * the result later" and the other is "I'm holding the connection open".
 *
 * Body is brief + outline — the same ArticleRequestSchema shape the internal
 * /api/article route takes (an approved outline from POST /v1/outlines, or
 * one the caller built itself), kept identical for the same reason
 * /v1/outlines reuses BriefSchema: one schema serves both surfaces with
 * nothing to keep in sync.
 *
 * Supports an optional `Idempotency-Key` header (Task 6) on the queued
 * (non-`?stream`) branch only — see lib/idempotency.ts. A retry with the
 * same key and body gets back the *original* job_id instead of a second job
 * being queued (and billed) for one logical request. The `?stream` branch
 * doesn't participate: there is no response to replay once the tokens have
 * already been written to a connection that timed out, and Task 5's own
 * framing — "for clients that can hold a connection" — is itself the
 * feature for callers who need delivery to survive a retry.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const streaming = url.searchParams.has("stream");

  const disabled = await generationDisabledReason();
  if (disabled) {
    return json({ error: { code: "generation_disabled", message: disabled } }, 503);
  }

  if (!streaming && !qstashConfigured()) {
    // Not a caller error — this app's own deploy is missing QSTASH_TOKEN.
    return json(
      {
        error: {
          code: "queue_unavailable",
          message: "The job queue is not configured. Try again later.",
        },
      },
      503,
    );
  }

  const auth = await apiKeyGuard(req);
  if (!auth.ok) return auth.response;
  const rateHeaders = apiKeyRateLimitHeaders(auth.rate);

  const rawBody = await req.text();
  const body = rawBody ? safeJsonParse(rawBody) : null;
  const parsed = ArticlesRequestSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      {
        error: {
          code: "invalid_request",
          message: "Request body does not match the expected brief + outline shape.",
          issues: parsed.error.issues,
        },
      },
      400,
      rateHeaders,
    );
  }

  const { brief, outline, callback_url } = parsed.data;

  if (streaming) {
    if (callback_url) {
      return json(
        {
          error: {
            code: "invalid_request",
            message: "callback_url is not supported with ?stream — the result is delivered on the open connection.",
          },
        },
        400,
        rateHeaders,
      );
    }
    return streamArticle(brief, outline, rateHeaders);
  }

  if (callback_url) {
    try {
      assertPublicHttpUrl(callback_url);
    } catch (err) {
      return json(
        {
          error: {
            code: "invalid_request",
            message: err instanceof Error ? err.message : "Invalid callback_url.",
          },
        },
        400,
        rateHeaders,
      );
    }
  }

  const idem = await beginIdempotent({
    keyId: auth.keyId,
    endpoint: ENDPOINT,
    idempotencyKey: req.headers.get("idempotency-key"),
    rawBody,
  });
  if (idem.mode === "conflict") return idem.response;
  if (idem.mode === "replay") return json(idem.body, idem.status, rateHeaders);
  const recordId = idem.mode === "start" ? idem.recordId : null;

  try {
    const store = createJobStore(auth.userId);
    const job = await store.create({
      keyId: auth.keyId,
      brief,
      outline,
      callbackUrl: callback_url ?? null,
    });

    await enqueueArticleJob(job.id);

    const responseBody = { job_id: job.id, status: "queued" };
    if (recordId) await finishIdempotent(recordId, 202, responseBody);
    return json(responseBody, 202, rateHeaders);
  } catch (err) {
    console.error("[v1/articles] failed to queue job", err);
    // Transient — nothing durable happened, so a retry should actually try
    // queueing again rather than replaying this failure forever.
    if (recordId) await abandonIdempotent(recordId);
    return json(
      { error: { code: "queue_failed", message: "Could not queue the job. Try again." } },
      502,
      rateHeaders,
    );
  }
}
