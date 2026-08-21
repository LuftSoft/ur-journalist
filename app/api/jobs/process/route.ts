import { generateText } from "ai";
import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import { articleSystemPrompt, articleUserPrompt } from "@/lib/ai/prompts";
import { generationDisabledReason, model, providerCallOptions, TOKEN_CAPS } from "@/lib/ai/provider";
import { deliverJobCallback } from "@/lib/jobs/callback";
import { completeJob, failJob, getJobForProcessing, markJobProcessing } from "@/lib/jobs/store";
import { articleTitle, readingTimeMinutes, wordCount } from "@/lib/markdown";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * QStash's consumer for Direction C, Task 3 — the only place a public-API
 * article job actually generates. `verifySignatureAppRouter` checks the
 * `upstash-signature` header against QSTASH_CURRENT_SIGNING_KEY /
 * QSTASH_NEXT_SIGNING_KEY (or the local dev server's own keys when QSTASH_DEV
 * is set) before this handler ever runs — without it, this route would be an
 * unauthenticated endpoint that generates a full article for anyone who POSTs
 * to it, paid for out of this app's own model budget.
 *
 * The message body only ever carries a job id (see lib/jobs/queue.ts) — this
 * re-reads brief/outline from the row rather than trusting the QStash payload
 * for content, so the row is always the single source of truth regardless of
 * how many times QStash redelivers the message.
 */
async function handler(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => null)) as { jobId?: unknown } | null;
  const jobId = typeof body?.jobId === "string" ? body.jobId : null;
  if (!jobId) {
    // Malformed message — retrying it would fail identically every time, so
    // this returns 200 to tell QStash the delivery is done, not 4xx/5xx,
    // which QStash would retry.
    console.error("[jobs/process] message missing jobId");
    return new Response(null, { status: 200 });
  }

  const job = await getJobForProcessing(jobId);
  if (!job) {
    console.error("[jobs/process] job not found", { jobId });
    return new Response(null, { status: 200 });
  }

  // A duplicate QStash delivery (retried after a slow-but-successful first
  // run, for instance) must not regenerate — and must not overwrite a result
  // the caller may have already read via GET /v1/jobs/:id.
  if (job.status === "completed" || job.status === "failed") {
    return new Response(null, { status: 200 });
  }

  await markJobProcessing(jobId, job.attempts);

  const disabled = await generationDisabledReason();
  if (disabled) {
    const jobError = { code: "generation_disabled", message: disabled };
    await failJob(jobId, jobError);
    await deliverJobCallback(job.callbackUrl, { id: jobId, status: "failed", error: jobError });
    return new Response(null, { status: 200 });
  }

  try {
    const { text } = await generateText({
      model: model("quality"),
      system: articleSystemPrompt(job.brief),
      prompt: articleUserPrompt(job.brief, job.outline),
      maxOutputTokens: TOKEN_CAPS.article,
      temperature: 0.75,
      providerOptions: providerCallOptions(),
    });

    const result = {
      markdown: text,
      title: articleTitle(text),
      wordCount: wordCount(text),
      readingTimeMinutes: readingTimeMinutes(text),
    };

    await completeJob(jobId, result);
    await deliverJobCallback(job.callbackUrl, { id: jobId, status: "completed", result });
  } catch (err) {
    // Never leak the provider's own error text — docs/growth-directions.md's
    // API surface rules call this out by name, same reasoning
    // app/api/v1/outlines/route.ts already follows.
    console.error("[jobs/process] generation failed", { jobId, err });
    const jobError = { code: "generation_failed", message: "The model failed to produce an article." };
    await failJob(jobId, jobError);
    await deliverJobCallback(job.callbackUrl, { id: jobId, status: "failed", error: jobError });
  }

  // Always 200: a generation failure is this job's own terminal state, not a
  // delivery failure. Letting QStash retry would just fail again identically
  // and spend the model budget a second time for nothing.
  return new Response(null, { status: 200 });
}

// verifySignatureAppRouter() throws synchronously — at module load, not at
// request time — when neither devMode nor both signing keys are present. It
// runs at the top level here, so an unconfigured deploy would otherwise fail
// `next build` itself while collecting this route's page data, not just this
// one route at request time. Guarded the same way lib/jobs/queue.ts's
// qstashConfigured() guards the producer side: missing config degrades this
// route to a 503, it doesn't take down the whole build.
const qstashSigningConfigured =
  process.env.QSTASH_DEV === "true" ||
  Boolean(process.env.QSTASH_CURRENT_SIGNING_KEY && process.env.QSTASH_NEXT_SIGNING_KEY);

export const POST = qstashSigningConfigured
  ? verifySignatureAppRouter(handler)
  : async () => new Response(null, { status: 503 });
