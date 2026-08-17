/**
 * Phase 4 / Direction C, Task 4 (first route) verification: proves
 * POST /v1/outlines end to end against a real running dev server — bearer
 * auth (missing/invalid key → 401), request validation (bad body → 400),
 * per-key rate limit headers, and a real model call producing a real
 * outline through a valid key.
 *
 *   node scripts/verify-outlines-v1.mjs
 *
 * Expects `pnpm dev` already running on PORT (default 5678) and a local
 * Supabase (`npx supabase start`). Reads SUPABASE_URL / SUPABASE_ANON_KEY /
 * SUPABASE_SERVICE_ROLE_KEY from .env.local, same loader shape as the other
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

const EMAIL = "v1-outlines-verify@example.com";
const PASSWORD = "verify-rls-password-123";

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
  console.log(`\nPOST /v1/outlines verification against ${BASE}\n`);

  await waitForServer();

  const userId = await createUser(EMAIL, PASSWORD);
  const generated = generateApiKey();
  const { data: keyRow, error: insertError } = await admin
    .from("api_keys")
    .insert({
      user_id: userId,
      name: "verify-outlines-v1",
      prefix: generated.prefix,
      key_hash: generated.hash,
    })
    .select("id")
    .single();
  if (insertError) throw new Error(`could not create api_keys row: ${insertError.message}`);

  const goodBrief = {
    topic: "Why outline-first beats prompt-in-wall-of-text-out AI writers",
    audience: "developers evaluating AI writing tools",
    tone: "technical",
    length: "short",
    language: "en",
    keywords: ["outline", "structured generation"],
  };

  // 1. No Authorization header at all.
  const noAuth = await fetch(`${BASE}/api/v1/outlines`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(goodBrief),
  });
  const noAuthBody = await noAuth.json();
  check(
    "missing Authorization header → 401 with stable error code",
    noAuth.status === 401 && noAuthBody?.error?.code === "unauthorized",
    JSON.stringify(noAuthBody),
  );

  // 2. Malformed / wrong-scheme Authorization header.
  const badScheme = await fetch(`${BASE}/api/v1/outlines`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Basic not-a-bearer-token" },
    body: JSON.stringify(goodBrief),
  });
  check("malformed Authorization scheme → 401", badScheme.status === 401);

  // 3. Well-formed but wrong key.
  const wrongKey = await fetch(`${BASE}/api/v1/outlines`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer blw_live_thisisnotarealkeyatall00000000",
    },
    body: JSON.stringify(goodBrief),
  });
  const wrongKeyBody = await wrongKey.json();
  check(
    "wrong key (valid shape, not resolvable) → 401",
    wrongKey.status === 401 && wrongKeyBody?.error?.code === "unauthorized",
    JSON.stringify(wrongKeyBody),
  );

  // 4. Valid key, invalid body.
  const badBody = await fetch(`${BASE}/api/v1/outlines`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${generated.key}`,
    },
    body: JSON.stringify({ topic: "x" }), // topic below min length (3) is fine actually — use truly invalid
  });
  const badBodyBody = await badBody.json();
  check(
    "valid key, topic too short → 400 with issues",
    badBody.status === 400 &&
      badBodyBody?.error?.code === "invalid_request" &&
      Array.isArray(badBodyBody?.error?.issues),
    JSON.stringify(badBodyBody),
  );

  // 5. Valid key, valid body → real generation.
  const good = await fetch(`${BASE}/api/v1/outlines`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${generated.key}`,
    },
    body: JSON.stringify(goodBrief),
  });
  const goodBody = await good.json().catch(() => null);
  check(
    "valid key + valid brief → 200 with a real outline",
    good.status === 200 &&
      typeof goodBody?.outline?.title === "string" &&
      goodBody.outline.title.length > 0 &&
      Array.isArray(goodBody.outline.sections) &&
      goodBody.outline.sections.length >= 4 &&
      goodBody.outline.sections.length <= 7,
    JSON.stringify(goodBody).slice(0, 500),
  );
  check(
    "response carries X-RateLimit-* headers",
    good.headers.get("x-ratelimit-limit") !== null &&
      good.headers.get("x-ratelimit-remaining") !== null,
  );
  if (goodBody?.outline) {
    console.log(`\n  sample outline title: "${goodBody.outline.title}"`);
    console.log(`  sections: ${goodBody.outline.sections.map((s) => s.heading).join(" | ")}\n`);
  }

  // 6. Revoked key is rejected.
  await admin.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", keyRow.id);
  const revoked = await fetch(`${BASE}/api/v1/outlines`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${generated.key}`,
    },
    body: JSON.stringify(goodBrief),
  });
  check("revoked key → 401", revoked.status === 401);

  await admin.auth.admin.deleteUser(userId);

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(`\nverification aborted: ${error.message}\n`);
  process.exit(1);
});
