/**
 * Direction F, v1 verification (docs/growth-directions-ii.md).
 *
 * lib/usage.ts's RLS story is not new — generation_events' policies are
 * already covered by scripts/verify-rls.mjs (own-read, cross-user-blocked,
 * no insert grant for `authenticated`). What's new here is the aggregation
 * logic (`summarizeGenerationEvents`), which is worth checking against real
 * rows because "zero-fill 30 days, group by kind, exclude anything older"
 * is exactly the kind of off-by-one that reads correctly and isn't.
 *
 * `summarizeGenerationEvents` is deliberately re-implemented below rather
 * than imported: `lib/usage.ts` pulls in `@/lib/supabase/server`, which
 * only resolves under Next's own bundler, and every other script in this
 * directory already keeps itself self-contained for the same reason — see
 * verify-rls.mjs. Keep the two in sync if the aggregation logic changes.
 *
 *   node scripts/verify-usage.mjs
 *
 * Reads SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY from the
 * environment, falling back to NEXT_PUBLIC_* names so a configured .env.local
 * works as-is.
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

const WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function dayKey(iso) {
  return iso.slice(0, 10);
}

function summarizeGenerationEvents(rows, windowDays = WINDOW_DAYS) {
  const byDayMap = new Map();
  for (let i = windowDays - 1; i >= 0; i--) {
    byDayMap.set(dayKey(new Date(Date.now() - i * DAY_MS).toISOString()), 0);
  }

  const byKindMap = new Map();

  for (const row of rows) {
    const day = dayKey(row.created_at);
    if (byDayMap.has(day)) byDayMap.set(day, (byDayMap.get(day) ?? 0) + 1);
    byKindMap.set(row.kind, (byKindMap.get(row.kind) ?? 0) + 1);
  }

  const byDay = Array.from(byDayMap, ([date, count]) => ({ date, count }));
  const byKind = Array.from(byKindMap, ([kind, count]) => ({ kind, count })).sort(
    (a, b) => b.count - a.count,
  );

  return { windowDays, total: rows.length, byDay, byKind };
}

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
const ANON =
  process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL_ || !ANON || !SERVICE) {
  console.error(
    "Missing config. Need SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.",
  );
  process.exit(1);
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

async function createUser(email) {
  const { data: existing } = await admin.auth.admin.listUsers({ perPage: 200 });
  const found = existing?.users?.find((u) => u.email === email);
  if (found) await admin.auth.admin.deleteUser(found.id);

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: "verify-usage-password-123",
    email_confirm: true,
  });
  if (error) throw new Error(`createUser(${email}): ${error.message}`);
  return data.user.id;
}

const EMAIL = "usage-carol@example.com";

async function main() {
  console.log(`\nUsage dashboard verification against ${URL_}\n`);

  const userId = await createUser(EMAIL);

  // Clean slate — a re-run should not double-count a previous run's rows.
  await admin.from("generation_events").delete().eq("user_id", userId);

  const now = Date.now();
  const rows = [
    // Today: 2 outlines, 1 article.
    { user_id: userId, kind: "outline", created_at: new Date(now).toISOString() },
    { user_id: userId, kind: "outline", created_at: new Date(now - 60_000).toISOString() },
    { user_id: userId, kind: "article", created_at: new Date(now).toISOString() },
    // 5 days ago: 1 seo, 1 repurpose.
    { user_id: userId, kind: "seo", created_at: new Date(now - 5 * DAY_MS).toISOString() },
    {
      user_id: userId,
      kind: "repurpose",
      created_at: new Date(now - 5 * DAY_MS).toISOString(),
    },
    // 29 days ago: exactly at the edge of the 30-day window — must be included.
    {
      user_id: userId,
      kind: "outline",
      created_at: new Date(now - 29 * DAY_MS).toISOString(),
    },
    // 40 days ago: outside the window — must be excluded from everything.
    {
      user_id: userId,
      kind: "outline",
      created_at: new Date(now - 40 * DAY_MS).toISOString(),
    },
  ];

  const insert = await admin.from("generation_events").insert(rows);
  check("seeded generation_events rows", !insert.error, insert.error?.message);

  // Same query shape lib/usage.ts's loadUsageSummary runs, via the service
  // role here only because this script has no browser session to sign in
  // with — the RLS story itself is scripts/verify-rls.mjs's job, not this
  // script's. This script is about the aggregation, not the authorization.
  const since = new Date(now - 30 * DAY_MS);
  const { data, error } = await admin
    .from("generation_events")
    .select("kind, created_at")
    .eq("user_id", userId)
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: true });

  check("query returned rows", !error && Array.isArray(data), error?.message);

  const summary = summarizeGenerationEvents(data ?? []);

  check(
    "40-day-old row excluded from the 30-day window",
    summary.total === 6,
    `total was ${summary.total}, expected 6`,
  );
  check("byDay has exactly 30 entries", summary.byDay.length === 30);

  // Index 0 is the oldest day in the window (29 days ago), index 29 is
  // today — the zero-fill loop inserts oldest-first, so Map iteration order
  // (which Array.from preserves) puts them in that order.
  const oldest = summary.byDay[0];
  const today = summary.byDay[29];
  const fiveDaysAgo = summary.byDay[24];
  const untouchedDay = summary.byDay[10]; // 19 days ago — nothing seeded there

  check(
    "the 29-day-old row lands in the oldest bucket, not dropped at the window edge",
    oldest.count === 1,
    `oldest bucket (${oldest.date}) had count ${oldest.count}, expected 1`,
  );
  check(
    "today's bucket has all 3 of today's events",
    today.count === 3,
    `today's bucket (${today.date}) had count ${today.count}, expected 3`,
  );
  check(
    "the 5-days-ago bucket has both events seeded there",
    fiveDaysAgo.count === 2,
    `5-days-ago bucket (${fiveDaysAgo.date}) had count ${fiveDaysAgo.count}, expected 2`,
  );
  check(
    "a day with no events is zero-filled, not absent",
    untouchedDay.count === 0,
    `bucket (${untouchedDay.date}) had count ${untouchedDay.count}, expected 0`,
  );
  check(
    "byKind groups and sorts by count, descending",
    summary.byKind[0].kind === "outline" &&
      summary.byKind[0].count === 3 &&
      summary.byKind.every((entry, i) => i === 0 || entry.count <= summary.byKind[i - 1].count),
    JSON.stringify(summary.byKind),
  );
  check(
    "every kind seeded shows up exactly once in byKind",
    new Set(summary.byKind.map((k) => k.kind)).size === summary.byKind.length &&
      ["outline", "article", "seo", "repurpose"].every((kind) =>
        summary.byKind.some((entry) => entry.kind === kind),
      ),
  );

  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
