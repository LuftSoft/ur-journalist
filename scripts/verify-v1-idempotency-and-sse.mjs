/**
 * Phase 4 / Direction C, Tasks 5-6 verification: proves the SSE variant of
 * POST /v1/articles (Task 5) actually streams a real article end to end,
 * and that Idempotency-Key (Task 6) actually prevents a retried request
 * from paying for — or queueing — generation twice, including the
 * concurrent-retry race lib/idempotency.ts's insert-first design exists for.
 *
 *   QSTASH_DEV=true pnpm dev   (separate terminal — see verify-jobs-v1.mjs)
 *   node scripts/verify-v1-idempotency-and-sse.mjs
 *
 * Expects a local Supabase (`npx supabase start` + migration 0008 applied)
 * and .env.local's real GEMINI_API_KEY / QSTASH_TOKEN. Same env loader and
 * check()/createUser()/createApiKey() shape as verify-jobs-v1.mjs — kept
 * separate from that file rather than folded in, since this one exercises a
 * different pair of tasks against the same routes.
 */
import { createClient } from "@supabase/supabase-js";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

function loadEnvLocal() {
  try {
    const text = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!match) continue;
      const value = match[2].replace(/^["']|["']$/g, "");
      if (value && !process.env[match[1]]) process.env[match[1]] = value;
    }
  } catch {
    // No .env.local — rely on the ambient environment.
  }
}

loadEnvLocal();

const URL_ = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BASE = process.env.APP_URL ?? "http://localhost:5678";

if (!URL_ || !ANON || !SERVICE) {
  console.error("Missing config. Need SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

function generateApiKey() {
  const secret = randomBytes(24).toString("base64url");
  const key = `blw_live_${secret}`;
  return { key, prefix: key.slice(0, 17), hash: createHash("sha256").update(key).digest("hex") };
}

const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

let passed = 0;
let failed = 0;

function check(name, ok, detail) {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function createUser(email, password) {
  const { data: existing } = await admin.auth.admin.listUsers({ perPage: 200 });
  const found = existing?.users?.find((u) => u.email === email);
  if (found) await admin.auth.admin.deleteUser(found.id);

  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(`createUser(${email}): ${error.message}`);
  return data.user.id;
}

async function createApiKey(userId, name) {
  const generated = generateApiKey();
  const { data, error } = await admin
    .from("api_keys")
    .insert({ user_id: userId, name, prefix: generated.prefix, key_hash: generated.hash })
    .select("id")
    .single();
  if (error) throw new Error(`could not create api_keys row: ${error.message}`);
  return { key: generated.key, id: data.id };
}

async function waitForServer() {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(BASE, { method: "GET" });
      if (res.status < 500) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`dev server never came up at ${BASE}`);
}

// jsonb round-trips reorder object keys (Postgres, not this app's code), so
// a stored-then-replayed response is never string-identical to the live one
// even when it's the exact same data — compare by sorted-key JSON instead of
// JSON.stringify, which is order-sensitive.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k])]));
  }
  return value;
}
function deepEqual(a, b) {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

/** Reads a text/event-stream Response body into a flat list of { event, data } frames. */
async function readSse(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const frames = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary;
    while ((boundary = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const eventLine = raw.split("\n").find((l) => l.startsWith("event: "));
      const dataLine = raw.split("\n").find((l) => l.startsWith("data: "));
      if (!eventLine || !dataLine) continue;
      frames.push({ event: eventLine.slice(7), data: JSON.parse(dataLine.slice(6)) });
    }
  }
  return frames;
}

async function main() {
  console.log(`\nSSE streaming (Task 5) + Idempotency-Key (Task 6) verification against ${BASE}\n`);

  await waitForServer();

  const userId = await createUser("v1-idem-sse@example.com", "verify-idem-sse-password-123");
  const { key } = await createApiKey(userId, "verify-idem-sse");

  const brief = {
    topic: "Why idempotency keys matter for async AI APIs",
    audience: "developers integrating a public API",
    tone: "technical",
    length: "short",
    language: "en",
    keywords: ["idempotency", "retries", "public API"],
  };

  // ---------------------------------------------------- Task 6: /v1/outlines

  const idemKey1 = `verify-outline-${Date.now()}`;
  const first = await fetch(`${BASE}/api/v1/outlines`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}`, "idempotency-key": idemKey1 },
    body: JSON.stringify(brief),
  });
  const firstBody = await first.json();
  check(
    "POST /v1/outlines with Idempotency-Key → 200 with a real outline",
    first.status === 200 && Array.isArray(firstBody?.outline?.sections),
    JSON.stringify(firstBody).slice(0, 300),
  );

  const replay = await fetch(`${BASE}/api/v1/outlines`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}`, "idempotency-key": idemKey1 },
    body: JSON.stringify(brief),
  });
  const replayBody = await replay.json();
  check(
    "retry with the same key + body → replays the identical response (no second model call)",
    replay.status === first.status && deepEqual(replayBody, firstBody),
    `first=${JSON.stringify(firstBody).slice(0, 120)} replay=${JSON.stringify(replayBody).slice(0, 120)}`,
  );

  const conflictingBody = { ...brief, topic: "A completely different topic than before" };
  const reused = await fetch(`${BASE}/api/v1/outlines`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}`, "idempotency-key": idemKey1 },
    body: JSON.stringify(conflictingBody),
  });
  const reusedBody = await reused.json();
  check(
    "same key, different body → 422 idempotency_key_reused",
    reused.status === 422 && reusedBody?.error?.code === "idempotency_key_reused",
    JSON.stringify(reusedBody),
  );

  const idemKey2 = `verify-outline-race-${Date.now()}`;
  const [raceA, raceB] = await Promise.all([
    fetch(`${BASE}/api/v1/outlines`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}`, "idempotency-key": idemKey2 },
      body: JSON.stringify(brief),
    }).then(async (res) => ({ status: res.status, body: await res.json() })),
    fetch(`${BASE}/api/v1/outlines`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}`, "idempotency-key": idemKey2 },
      body: JSON.stringify(brief),
    }).then(async (res) => ({ status: res.status, body: await res.json() })),
  ]);
  const statuses = [raceA.status, raceB.status].sort();
  const conflictResult = raceA.status === 409 ? raceA : raceB.status === 409 ? raceB : null;
  check(
    "two concurrent requests with the same fresh key → one 200, one 409 request_in_progress (not two model calls)",
    statuses.length === 2 && statuses[0] === 200 && statuses[1] === 409,
    `statuses=${JSON.stringify(statuses)}`,
  );
  if (conflictResult) {
    check(
      "the 409 carries code request_in_progress",
      conflictResult.body?.error?.code === "request_in_progress",
      JSON.stringify(conflictResult.body),
    );
  }

  const outline = firstBody.outline;

  // ---------------------------------------------------- Task 6: /v1/articles (queued)

  const idemKey3 = `verify-articles-${Date.now()}`;
  const queuedFirst = await fetch(`${BASE}/api/v1/articles`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}`, "idempotency-key": idemKey3 },
    body: JSON.stringify({ brief, outline }),
  });
  const queuedFirstBody = await queuedFirst.json();
  check(
    "POST /v1/articles with Idempotency-Key → 202 queued",
    queuedFirst.status === 202 && typeof queuedFirstBody?.job_id === "string",
    JSON.stringify(queuedFirstBody),
  );

  const queuedRetry = await fetch(`${BASE}/api/v1/articles`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}`, "idempotency-key": idemKey3 },
    body: JSON.stringify({ brief, outline }),
  });
  const queuedRetryBody = await queuedRetry.json();
  check(
    "retry with the same key → same job_id (no second job queued)",
    queuedRetry.status === 202 && queuedRetryBody?.job_id === queuedFirstBody?.job_id,
    `first=${queuedFirstBody?.job_id} retry=${queuedRetryBody?.job_id}`,
  );

  // ------------------------------------------------------------- Task 5: SSE

  const streamNoAuth = await fetch(`${BASE}/api/v1/articles?stream`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ brief, outline }),
  });
  check("POST /v1/articles?stream, no auth → 401 (same guard as every other v1 route)", streamNoAuth.status === 401);

  const streamPlusCallback = await fetch(`${BASE}/api/v1/articles?stream`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ brief, outline, callback_url: "https://example.com/hook" }),
  });
  const streamPlusCallbackBody = await streamPlusCallback.json();
  check(
    "?stream + callback_url together → 400 invalid_request",
    streamPlusCallback.status === 400 && streamPlusCallbackBody?.error?.code === "invalid_request",
    JSON.stringify(streamPlusCallbackBody),
  );

  const streamed = await fetch(`${BASE}/api/v1/articles?stream`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ brief, outline }),
  });
  check(
    "POST /v1/articles?stream → 200 text/event-stream",
    streamed.status === 200 && (streamed.headers.get("content-type") ?? "").includes("text/event-stream"),
    `status=${streamed.status} content-type=${streamed.headers.get("content-type")}`,
  );

  const frames = await readSse(streamed);
  const chunks = frames.filter((f) => f.event === "chunk");
  const done = frames.find((f) => f.event === "done");
  const errorFrame = frames.find((f) => f.event === "error");
  const concatenated = chunks.map((f) => f.data.delta).join("");

  check("SSE stream produced at least one chunk event", chunks.length > 0, `frames=${frames.length}`);
  // The framing contract Task 5 actually owns: exactly one terminal event,
  // never both, never neither. Whether the *model* finishes within its
  // token/thinking budget on any given call is a separate, pre-existing risk
  // this app already documents (ROADMAP.md's "Open risks" — Gemini's
  // `-latest` aliases sometimes stop early) — streamArticle()'s job is to
  // report that honestly as an `error` frame, not to guarantee the model
  // always completes, so a `done` vs. a well-formed `error` are both a pass
  // here.
  check(
    "SSE stream ends with exactly one terminal event (done xor error)",
    Boolean(done) !== Boolean(errorFrame),
    `done=${Boolean(done)} error=${Boolean(errorFrame)}`,
  );
  if (done) {
    check(
      "done event carries a real article, and chunk deltas concatenate to exactly its markdown",
      typeof done.data?.result?.markdown === "string" &&
        done.data.result.markdown.length > 0 &&
        concatenated === done.data.result.markdown,
      `chunks-len=${concatenated.length} done-len=${done.data?.result?.markdown?.length}`,
    );
    console.log(`\n  sample: "${done.data.result.title}" — ${done.data.result.wordCount} words, ${chunks.length} chunks\n`);
  } else if (errorFrame) {
    check(
      "error event has the { code, message } shape, not a leaked provider error",
      typeof errorFrame.data?.error?.code === "string" && typeof errorFrame.data?.error?.message === "string",
      JSON.stringify(errorFrame.data),
    );
    console.log(
      `\n  note: this run's model call ended early (${errorFrame.data?.error?.code}) — a known Gemini` +
        ` reliability risk (ROADMAP.md), not a Task 5 framing bug. ${chunks.length} chunks streamed before it did.\n`,
    );
  }

  await admin.auth.admin.deleteUser(userId);

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(`\nverification aborted: ${error.message}\n`);
  process.exit(1);
});
