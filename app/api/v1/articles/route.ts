import { z } from "zod";
import { apiKeyGuard, apiKeyRateLimitHeaders } from "@/lib/api-keys/auth";
import { generationDisabledReason } from "@/lib/ai/provider";
import { ArticleRequestSchema } from "@/lib/ai/schemas";
import { enqueueArticleJob, qstashConfigured } from "@/lib/jobs/queue";
import { createJobStore } from "@/lib/jobs/store";
import { assertPublicHttpUrl } from "@/lib/publish/url-safety";

export const runtime = "nodejs";
// This route only validates and enqueues — the 30-60s generation itself runs
// in app/api/jobs/process (the QStash consumer), which is exactly the split
// docs/growth-directions.md's Task 3 exists to make.
export const maxDuration = 30;

function json(body: unknown, status: number, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

const ArticlesRequestSchema = ArticleRequestSchema.extend({
  // Optional — "a webhook callback so callers don't have to poll"
  // (docs/growth-directions.md). Capped well above any real webhook URL;
  // this is a sanity bound, not a meaningful security control on its own —
  // assertPublicHttpUrl below is what actually matters.
  callback_url: z.string().url().max(500).optional(),
});

/**
 * Public API — Direction C, Task 4's second route, and the first one that
 * needs Task 3's job queue: an article takes 30-60s, too slow for a
 * synchronous response (docs/growth-directions.md calls this out as the
 * decision that "shapes everything" for this whole direction). Returns 202
 * with a job id immediately; the caller polls GET /v1/jobs/:id or supplies
 * `callback_url` to get pushed the result instead.
 *
 * Body is brief + outline — the same ArticleRequestSchema shape the internal
 * /api/article route takes (an approved outline from POST /v1/outlines, or
 * one the caller built itself), kept identical for the same reason
 * /v1/outlines reuses BriefSchema: one schema serves both surfaces with
 * nothing to keep in sync.
 */
export async function POST(req: Request) {
  const disabled = await generationDisabledReason();
  if (disabled) {
    return json({ error: { code: "generation_disabled", message: disabled } }, 503);
  }

  if (!qstashConfigured()) {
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

  const body = await req.json().catch(() => null);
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
      apiKeyRateLimitHeaders(auth.rate),
    );
  }

  const { brief, outline, callback_url } = parsed.data;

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
        apiKeyRateLimitHeaders(auth.rate),
      );
    }
  }

  try {
    const store = createJobStore(auth.userId);
    const job = await store.create({
      keyId: auth.keyId,
      brief,
      outline,
      callbackUrl: callback_url ?? null,
    });

    await enqueueArticleJob(job.id);

    return json({ job_id: job.id, status: "queued" }, 202, apiKeyRateLimitHeaders(auth.rate));
  } catch (err) {
    console.error("[v1/articles] failed to queue job", err);
    return json(
      { error: { code: "queue_failed", message: "Could not queue the job. Try again." } },
      502,
      apiKeyRateLimitHeaders(auth.rate),
    );
  }
}
