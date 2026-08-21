import type { JobError, JobResult, JobStatus } from "./types";

type CallbackPayload = {
  id: string;
  status: JobStatus;
  result?: JobResult;
  error?: JobError;
};

/**
 * Best-effort webhook delivery — "so callers don't have to poll"
 * (docs/growth-directions.md). Deliberately fire-and-log rather than
 * fire-and-retry: the caller can always fall back to GET /v1/jobs/:id, and
 * app/api/jobs/process/route.ts already returns 200 to QStash regardless of
 * this outcome, so a flaky callback endpoint must never turn into a QStash
 * redelivery that would regenerate the article.
 *
 * `callback_url` was already run through lib/publish/url-safety.ts's SSRF
 * guard at POST /v1/articles time (same guard publish_targets' site_url
 * uses) — not re-checked here, since a job's callback_url never changes
 * after creation.
 */
export async function deliverJobCallback(
  callbackUrl: string | null,
  payload: CallbackPayload,
): Promise<void> {
  if (!callbackUrl) return;

  try {
    const response = await fetch(callbackUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.warn("[jobs/callback] non-2xx from callback_url", {
        jobId: payload.id,
        status: response.status,
      });
    }
  } catch (err) {
    console.warn("[jobs/callback] delivery failed", { jobId: payload.id, err });
  }
}
