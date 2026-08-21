import { Client } from "@upstash/qstash";
import { siteUrl } from "@/lib/site";

let client: Client | null | undefined;

/**
 * `Client` reads `QSTASH_DEV` itself when `devMode` is left undefined — the
 * local `@upstash/qstash-cli dev` server case — so this deliberately doesn't
 * pass `devMode` and doesn't hardcode `baseUrl`, letting the SDK pick
 * `QSTASH_URL`/dev-server automatically the same way it already reads
 * `QSTASH_TOKEN`.
 */
function qstashClient(): Client | null {
  if (client !== undefined) return client;
  const token = process.env.QSTASH_TOKEN;
  client = token ? new Client({ token }) : null;
  return client;
}

export function qstashConfigured(): boolean {
  return Boolean(process.env.QSTASH_TOKEN);
}

/**
 * Publishes a queued job to app/api/jobs/process, the only route that ever
 * runs actual generation for the public API — docs/growth-directions.md's
 * Direction C, Task 3. The consumer re-reads the job row by id rather than
 * receiving brief/outline in the message body, so the QStash payload here is
 * deliberately minimal and never needs to change shape if the job's own
 * columns do.
 */
export async function enqueueArticleJob(jobId: string): Promise<void> {
  const c = qstashClient();
  if (!c) {
    throw new Error("QStash is not configured — QSTASH_TOKEN is missing.");
  }

  await c.publishJSON({
    url: `${siteUrl()}/api/jobs/process`,
    body: { jobId },
    // QStash's own retry, independent of this app's job status — a transient
    // failure to reach this app's consumer (cold start, deploy in progress)
    // gets retried by QStash before the job is ever marked "processing".
    retries: 3,
  });
}
