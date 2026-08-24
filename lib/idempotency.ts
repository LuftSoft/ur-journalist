import { createHash } from "node:crypto";
import { adminSupabase } from "@/lib/supabase/admin";

const MAX_KEY_LENGTH = 200;
// A crashed handler (process killed between INSERT and finish/abandon)
// leaves a row stuck at 'in_progress' forever. Past this age it's treated
// as abandoned rather than a live request — generous relative to every
// public-API route's own maxDuration (60s at most), so it never pre-empts a
// request that's still genuinely running.
const STALE_MS = 120_000;

type IdempotencyRow = {
  id: string;
  status: "in_progress" | "completed";
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
  created_at: string;
};

function hash(rawBody: string): string {
  return createHash("sha256").update(rawBody).digest("hex");
}

function conflict(status: number, code: string, message: string): Response {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function client() {
  const supabase = adminSupabase();
  if (!supabase) {
    throw new Error("Supabase is not configured — the public API requires accounts to be enabled.");
  }
  return supabase;
}

export type IdempotencyOutcome =
  // No Idempotency-Key header was sent — the route runs exactly as if this
  // module didn't exist.
  | { mode: "none" }
  // A prior request with this key + endpoint already completed. Replay its
  // response verbatim; the handler must not run again.
  | { mode: "replay"; status: number; body: unknown }
  // Reject and send straight back to the caller: either this key was reused
  // for a different request body, or another request with the same key is
  // still in flight.
  | { mode: "conflict"; response: Response }
  // No prior record. `recordId` must be passed to finishIdempotent() (on a
  // response worth caching) or abandonIdempotent() (to let a retry actually
  // retry) before the route returns — every exit path.
  | { mode: "start"; recordId: string };

/**
 * Task 6 (docs/growth-directions.md, Direction C): "a client that retries
 * on timeout must not be billed twice for one article." Call once per
 * request, right after apiKeyGuard, before parsing the body for validation.
 *
 * `endpoint` is a fixed literal per route (e.g. "POST /v1/outlines") —
 * see supabase/migrations/0008_idempotency_keys.sql for why this is a
 * string, not a foreign key.
 */
export async function beginIdempotent(params: {
  keyId: string;
  endpoint: string;
  idempotencyKey: string | null;
  rawBody: string;
}): Promise<IdempotencyOutcome> {
  const { keyId, endpoint, idempotencyKey, rawBody } = params;
  if (!idempotencyKey) return { mode: "none" };

  if (idempotencyKey.length > MAX_KEY_LENGTH) {
    return {
      mode: "conflict",
      response: conflict(
        400,
        "invalid_idempotency_key",
        `Idempotency-Key must be ${MAX_KEY_LENGTH} characters or fewer.`,
      ),
    };
  }

  const requestHash = hash(rawBody);
  const db = client();

  const inserted = await db
    .from("idempotency_keys")
    .insert({ key_id: keyId, endpoint, idempotency_key: idempotencyKey, request_hash: requestHash })
    .select("id")
    .single();

  if (!inserted.error) {
    return { mode: "start", recordId: (inserted.data as { id: string }).id };
  }

  // Anything other than "unique_violation" is a real infra failure, not a
  // retry race — let it propagate as a 500 rather than misreporting it as a
  // conflict.
  if (inserted.error.code !== "23505") {
    throw new Error(inserted.error.message);
  }

  const existing = await db
    .from("idempotency_keys")
    .select("id, status, request_hash, response_status, response_body, created_at")
    .eq("key_id", keyId)
    .eq("endpoint", endpoint)
    .eq("idempotency_key", idempotencyKey)
    .single();

  if (existing.error) throw new Error(existing.error.message);
  const row = existing.data as IdempotencyRow;

  if (row.request_hash !== requestHash) {
    return {
      mode: "conflict",
      response: conflict(
        422,
        "idempotency_key_reused",
        "This Idempotency-Key was already used for a request with a different body.",
      ),
    };
  }

  if (row.status === "completed") {
    return { mode: "replay", status: row.response_status ?? 200, body: row.response_body };
  }

  // status === 'in_progress': either a genuine concurrent retry (the common
  // case Task 6 exists for) or a crashed handler that never called
  // finish/abandon. Only the latter is safe to take over — reusing an id
  // that another live request still owns would let two handlers finish()
  // the same row.
  const age = Date.now() - Date.parse(row.created_at);
  if (age < STALE_MS) {
    return {
      mode: "conflict",
      response: conflict(
        409,
        "request_in_progress",
        "A request with this Idempotency-Key is still being processed. Retry shortly.",
      ),
    };
  }

  const reclaimed = await db
    .from("idempotency_keys")
    .update({ status: "in_progress", request_hash: requestHash, response_status: null, response_body: null })
    .eq("id", row.id)
    .eq("status", "in_progress") // no-op guard: loses the race harmlessly if it just got claimed
    .select("id")
    .single();

  if (reclaimed.error) throw new Error(reclaimed.error.message);
  return { mode: "start", recordId: (reclaimed.data as { id: string }).id };
}

/**
 * Persists the response so a retry with the same key replays it instead of
 * re-running the handler. Call this only for a response worth caching — a
 * deterministic outcome (2xx success, 4xx validation) that should be
 * returned identically next time. See abandonIdempotent() for the
 * transient-failure case.
 */
export async function finishIdempotent(recordId: string, status: number, body: unknown): Promise<void> {
  const { error } = await client()
    .from("idempotency_keys")
    .update({ status: "completed", response_status: status, response_body: body })
    .eq("id", recordId);

  if (error) throw new Error(error.message);
}

/**
 * Deletes the in-progress placeholder after a transient failure (a 502/503
 * this app's own side caused, not the caller's). Nothing durable happened,
 * so the caller's retry should actually attempt generation again rather
 * than being stuck replaying a failure — or worse, permanently blocked on a
 * row nothing will ever complete.
 */
export async function abandonIdempotent(recordId: string): Promise<void> {
  const { error } = await client().from("idempotency_keys").delete().eq("id", recordId);
  if (error) throw new Error(error.message);
}
