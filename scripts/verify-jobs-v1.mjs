/**
 * Phase 4 / Direction C, Task 3 + the rest of Task 4 verification: proves the
 * QStash job queue end to end — POST /v1/articles queues a real job, QStash
 * (local dev server, QSTASH_DEV=true) delivers it to the signed
 * app/api/jobs/process consumer, a real model call writes the article, and
 * GET /v1/jobs/:id returns the finished result. Also covers auth, request
 * validation, the callback_url SSRF guard, and cross-user job isolation.
 *
 *   QSTASH_DEV=true pnpm dev   (separate terminal — enables the SDK's own
 *                               local QStash dev server, see lib/jobs/queue.ts)
 *   node scripts/verify-jobs-v1.mjs
 *
 * Expects a local Supabase (`npx supabase start`) and .env.local's real
 * GEMINI_API_KEY / QSTASH_TOKEN — QSTASH_DEV overrides QStash to the local
 * dev server regardless of what QSTASH_TOKEN is set to, so this never
 * touches the real cloud queue. Same env loader shape as the other
 * verify-*.mjs scripts.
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

// Same shape as lib/api-keys/crypto.ts, reimplemented so this script has no
// dependency on the app's TS build.
function generateApiKey() {
  const secret = randomBytes(24).toString("base64url");
  const key = `blw_live_${secret}`;
  return { key, prefix: key.slice(0, 17), hash: createHash("sha256").update(key).digest("hex") };
}

const admin = createClient(URL_, SERVICE, {
  auth: { persistSession: false, autoRefreshToken: false },
});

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

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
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

async function main() {
  console.log(`\nJob queue (Direction C, Task 3 + Task 4) verification against ${BASE}\n`);

  await waitForServer();

  const ownerId = await createUser("v1-jobs-owner@example.com", "verify-jobs-password-123");
  const owner = await createApiKey(ownerId, "verify-jobs-owner");
  const strangerId = await createUser("v1-jobs-stranger@example.com", "verify-jobs-password-123");
  const stranger = await createApiKey(strangerId, "verify-jobs-stranger");

  const brief = {
    topic: "Why job queues beat synchronous APIs for slow AI generation",
    audience: "developers building on a public API",
    tone: "technical",
    length: "short",
    language: "en",
    keywords: ["job queue", "async API", "QStash"],
  };

  // --- auth + validation on POST /v1/articles -------------------------------

  const noAuth = await fetch(`${BASE}/api/v1/articles`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ brief, outline: { title: "x", angle: "x", sections: [] } }),
  });
  const noAuthBody = await noAuth.json();
  check(
    "POST /v1/articles, no auth → 401",
    noAuth.status === 401 && noAuthBody?.error?.code === "unauthorized",
    JSON.stringify(noAuthBody),
  );

  const badBody = await fetch(`${BASE}/api/v1/articles`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${owner.key}` },
    body: JSON.stringify({ brief }), // missing outline entirely
  });
  const badBodyJson = await badBody.json();
  check(
    "POST /v1/articles, valid key + missing outline → 400 with issues",
    badBody.status === 400 &&
      badBodyJson?.error?.code === "invalid_request" &&
      Array.isArray(badBodyJson?.error?.issues),
    JSON.stringify(badBodyJson),
  );

  // --- callback_url SSRF guard -----------------------------------------------

  // Need a real outline shape to get past ArticleRequestSchema before the
  // callback_url check runs — reuse the same outline the happy path below
  // will need anyway.
  const outlineRes = await fetch(`${BASE}/api/v1/outlines`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${owner.key}` },
    body: JSON.stringify(brief),
  });
  const outlineBody = await outlineRes.json();
  check(
    "POST /v1/outlines (setup) → 200 with a real outline",
    outlineRes.status === 200 && Array.isArray(outlineBody?.outline?.sections),
    JSON.stringify(outlineBody).slice(0, 300),
  );
  const outline = outlineBody.outline;

  const ssrf = await fetch(`${BASE}/api/v1/articles`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${owner.key}` },
    body: JSON.stringify({ brief, outline, callback_url: "http://127.0.0.1:9999/hook" }),
  });
  const ssrfBody = await ssrf.json();
  check(
    "callback_url pointing at a private address → 400 invalid_request (SSRF guard)",
    ssrf.status === 400 && ssrfBody?.error?.code === "invalid_request",
    JSON.stringify(ssrfBody),
  );

  // --- happy path: queue → QStash (local dev) → consumer → completed --------

  const queued = await fetch(`${BASE}/api/v1/articles`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${owner.key}` },
    body: JSON.stringify({ brief, outline }),
  });
  const queuedBody = await queued.json();
  check(
    "POST /v1/articles, valid key + brief + outline → 202 queued",
    queued.status === 202 && queuedBody?.status === "queued" && typeof queuedBody?.job_id === "string",
    JSON.stringify(queuedBody),
  );

  const jobId = queuedBody?.job_id;
  let finalJob = null;
  if (jobId) {
    const deadline = Date.now() + 90_000;
    let sawProcessing = false;
    while (Date.now() < deadline) {
      const res = await fetch(`${BASE}/api/v1/jobs/${jobId}`, {
        headers: { authorization: `Bearer ${owner.key}` },
      });
      const body = await res.json();
      if (body.status === "processing") sawProcessing = true;
      if (body.status === "completed" || body.status === "failed") {
        finalJob = body;
        break;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    check("job reached a terminal state within 90s", finalJob !== null, JSON.stringify(finalJob));
    check(
      "QStash actually delivered the job (observed status=processing at least once, or it finished fast enough to skip straight to terminal)",
      sawProcessing || finalJob !== null,
    );
  }

  check(
    "finished job status is completed, not failed",
    finalJob?.status === "completed",
    JSON.stringify(finalJob).slice(0, 500),
  );
  check(
    "result has a non-empty markdown article with the outline's title",
    typeof finalJob?.result?.markdown === "string" &&
      finalJob.result.markdown.length > 200 &&
      typeof finalJob.result.title === "string" &&
      finalJob.result.title.length > 0,
    JSON.stringify(finalJob?.result).slice(0, 300),
  );
  const sectionHeadings = (finalJob?.result?.markdown ?? "").split("\n").filter((l) => l.startsWith("## "));
  check(
    "article has roughly the outline's section count",
    sectionHeadings.length >= Math.max(1, outline.sections.length - 1),
    `outline had ${outline.sections.length} sections, article has ${sectionHeadings.length}`,
  );
  if (finalJob?.result) {
    console.log(`\n  sample: "${finalJob.result.title}" — ${finalJob.result.wordCount} words, ${sectionHeadings.length} sections\n`);
  }

  // --- GET /v1/jobs/:id: auth, not-found, cross-user isolation --------------

  if (jobId) {
    const noAuthGet = await fetch(`${BASE}/api/v1/jobs/${jobId}`);
    check("GET /v1/jobs/:id, no auth → 401", noAuthGet.status === 401);

    const strangerGet = await fetch(`${BASE}/api/v1/jobs/${jobId}`, {
      headers: { authorization: `Bearer ${stranger.key}` },
    });
    const strangerGetBody = await strangerGet.json();
    check(
      "GET /v1/jobs/:id with a different user's key → 404, not the owner's job",
      strangerGet.status === 404 && strangerGetBody?.error?.code === "not_found",
      JSON.stringify(strangerGetBody),
    );
  }

  const unknownGet = await fetch(`${BASE}/api/v1/jobs/00000000-0000-0000-0000-000000000000`, {
    headers: { authorization: `Bearer ${owner.key}` },
  });
  check("GET /v1/jobs/:id, unknown id → 404", unknownGet.status === 404);

  await admin.auth.admin.deleteUser(ownerId);
  await admin.auth.admin.deleteUser(strangerId);

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(`\nverification aborted: ${error.message}\n`);
  process.exit(1);
});
