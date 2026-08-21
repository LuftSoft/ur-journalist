import type { Brief, Outline } from "@/lib/ai/schemas";
import { adminSupabase } from "@/lib/supabase/admin";
import type { Job, JobError, JobResult, JobRow, JobStatus } from "./types";

const PUBLIC_COLUMNS = "id, status, result, error, created_at, updated_at";

function toTimestamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function toJob(
  row: Pick<JobRow, "id" | "status" | "result" | "error" | "created_at" | "updated_at">,
): Job {
  return {
    id: row.id,
    status: row.status,
    result: row.result,
    error: row.error,
    createdAt: toTimestamp(row.created_at),
    updatedAt: toTimestamp(row.updated_at),
  };
}

function client() {
  const supabase = adminSupabase();
  if (!supabase) {
    throw new Error("Supabase is not configured — the public API requires accounts to be enabled.");
  }
  return supabase;
}

/**
 * User-scoped operations for the public-API-facing side (create at POST
 * /v1/articles, read at GET /v1/jobs/:id). `jobs` grants `authenticated`
 * nothing at all (see the migration) — same shape as lib/api-keys/store.ts
 * and lib/publish/store.ts: every method here uses the service-role client
 * and filters `user_id` explicitly, because the service role bypasses RLS.
 */
export function createJobStore(userId: string) {
  return {
    async create(input: {
      keyId: string;
      brief: Brief;
      outline: Outline;
      callbackUrl: string | null;
    }): Promise<{ id: string }> {
      const { data, error } = await client()
        .from("jobs")
        .insert({
          user_id: userId,
          key_id: input.keyId,
          brief: input.brief,
          outline: input.outline,
          callback_url: input.callbackUrl,
        })
        .select("id")
        .single();

      if (error) throw new Error(error.message);
      return { id: (data as { id: string }).id };
    },

    async get(id: string): Promise<Job | null> {
      const { data, error } = await client()
        .from("jobs")
        .select(PUBLIC_COLUMNS)
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!data) return null;
      return toJob(data as JobRow);
    },
  };
}

/**
 * The QStash consumer's view of a job — everything it needs to actually run
 * the generation, none of the public columns above.
 */
type JobForProcessing = {
  id: string;
  status: JobStatus;
  brief: Brief;
  outline: Outline;
  callbackUrl: string | null;
  attempts: number;
};

/**
 * Unscoped by user, unlike every method above — this is called only from
 * app/api/jobs/process (the QStash consumer), which never has an external
 * caller's identity to scope by. That's safe here specifically because a job
 * id only ever reaches QStash through lib/jobs/queue.ts, called right after
 * POST /v1/articles creates the row — nothing outside this codebase can
 * produce a job id to feed the consumer, so there is no ownership check to
 * enforce the way every user-facing method above has one.
 */
export async function getJobForProcessing(id: string): Promise<JobForProcessing | null> {
  const { data, error } = await client()
    .from("jobs")
    .select("id, status, brief, outline, callback_url, attempts")
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  const row = data as Pick<
    JobRow,
    "id" | "status" | "brief" | "outline" | "callback_url" | "attempts"
  >;
  return {
    id: row.id,
    status: row.status,
    brief: row.brief,
    outline: row.outline,
    callbackUrl: row.callback_url,
    attempts: row.attempts,
  };
}

/** Marks a job as claimed for processing. attempts increments best-effort — a lost race here just undercounts a diagnostic field, nothing load-bearing reads it. */
export async function markJobProcessing(id: string, currentAttempts: number): Promise<void> {
  const { error } = await client()
    .from("jobs")
    .update({ status: "processing", attempts: currentAttempts + 1 })
    .eq("id", id);

  if (error) throw new Error(error.message);
}

export async function completeJob(id: string, result: JobResult): Promise<void> {
  const { error } = await client()
    .from("jobs")
    .update({ status: "completed", result, error: null })
    .eq("id", id);

  if (error) throw new Error(error.message);
}

export async function failJob(id: string, jobError: JobError): Promise<void> {
  const { error } = await client()
    .from("jobs")
    .update({ status: "failed", error: jobError })
    .eq("id", id);

  if (error) throw new Error(error.message);
}
