import { apiKeyGuard, apiKeyRateLimitHeaders } from "@/lib/api-keys/auth";
import { createJobStore } from "@/lib/jobs/store";

export const runtime = "nodejs";
export const maxDuration = 30;

function json(body: unknown, status: number, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/**
 * Public API — Direction C, Task 4's third route. Scoped by the calling
 * key's owning user, the same createJobStore(userId) shape POST
 * /v1/articles uses to create the row — a job id from one user's key cannot
 * be read by a different user's key, even a valid one.
 *
 * `result`/`error` are omitted entirely rather than sent as `null` while
 * still queued/processing — a caller checking `if (body.result)` shouldn't
 * have to also check `status`.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/v1/jobs/[id]">) {
  const auth = await apiKeyGuard(req);
  if (!auth.ok) return auth.response;

  const { id } = await ctx.params;
  const store = createJobStore(auth.userId);
  const job = await store.get(id);

  if (!job) {
    return json(
      { error: { code: "not_found", message: "No job with that id." } },
      404,
      apiKeyRateLimitHeaders(auth.rate),
    );
  }

  return json(
    {
      id: job.id,
      status: job.status,
      ...(job.result ? { result: job.result } : {}),
      ...(job.error ? { error: job.error } : {}),
    },
    200,
    apiKeyRateLimitHeaders(auth.rate),
  );
}
