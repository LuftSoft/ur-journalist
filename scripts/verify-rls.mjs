/**
 * Phase 2 verification: proves the RLS policies in
 * supabase/migrations/0001_documents.sql actually hold against real requests.
 *
 * The browser talks to Postgres directly with the anon key, so these policies
 * *are* the authorization layer. Reading the SQL is not evidence they work —
 * this asserts the behaviour with two real users and two real sessions.
 *
 *   node scripts/verify-rls.mjs
 *
 * Reads SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY from the
 * environment, falling back to NEXT_PUBLIC_* names so a configured .env.local
 * works as-is.
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

// -------------------------------------------------------------------- config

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

// ------------------------------------------------------------------ harness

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

/** A signed-in client, i.e. exactly what the browser holds. */
async function signedInClient(email, password) {
  const client = createClient(URL_, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return { client, userId: data.user.id };
}

async function createUser(email, password) {
  // Delete first so a re-run is not blocked by a leftover from the last one.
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

// --------------------------------------------------------------------- main

const PASSWORD = "verify-rls-password-123";
const EMAIL_A = "rls-alice@example.com";
const EMAIL_B = "rls-bob@example.com";

async function main() {
  console.log(`\nRLS verification against ${URL_}\n`);

  const idA = await createUser(EMAIL_A, PASSWORD);
  const idB = await createUser(EMAIL_B, PASSWORD);
  const { client: alice } = await signedInClient(EMAIL_A, PASSWORD);
  const { client: bob } = await signedInClient(EMAIL_B, PASSWORD);

  console.log("documents");

  // --- owner can insert
  const docId = crypto.randomUUID();
  const insert = await alice.from("documents").insert({
    id: docId,
    user_id: idA,
    brief: { topic: "alice's secret" },
    article: "alice body",
  });
  check("owner can insert own document", !insert.error, insert.error?.message);

  // --- insert on someone else's behalf is rejected by the with-check clause
  const forged = await alice.from("documents").insert({
    id: crypto.randomUUID(),
    user_id: idB,
    brief: { topic: "forged" },
    article: "",
  });
  check("cannot insert a document owned by another user", Boolean(forged.error));

  // --- owner reads it back
  const ownRead = await alice
    .from("documents")
    .select("id, article")
    .eq("id", docId)
    .maybeSingle();
  check(
    "owner can read own document",
    !ownRead.error && ownRead.data?.id === docId,
    ownRead.error?.message,
  );

  // --- the other user cannot see it
  const crossRead = await bob
    .from("documents")
    .select("id")
    .eq("id", docId)
    .maybeSingle();
  check(
    "other user cannot read it",
    !crossRead.error && crossRead.data === null,
    crossRead.data ? "row was visible" : crossRead.error?.message,
  );

  // --- nor list it
  const crossList = await bob.from("documents").select("id");
  check(
    "other user's list does not include it",
    !crossList.error && !(crossList.data ?? []).some((r) => r.id === docId),
    crossList.error?.message,
  );

  // --- nor update it. RLS makes this a no-op, not an error: zero rows match.
  const crossUpdate = await bob
    .from("documents")
    .update({ article: "hijacked" })
    .eq("id", docId)
    .select("id");
  check(
    "other user cannot update it",
    !crossUpdate.error && (crossUpdate.data ?? []).length === 0,
    crossUpdate.error?.message,
  );

  // --- nor delete it
  const crossDelete = await bob
    .from("documents")
    .delete()
    .eq("id", docId)
    .select("id");
  check(
    "other user cannot delete it",
    !crossDelete.error && (crossDelete.data ?? []).length === 0,
    crossDelete.error?.message,
  );

  // --- and it really is still there and unchanged
  const after = await alice
    .from("documents")
    .select("article")
    .eq("id", docId)
    .maybeSingle();
  check(
    "document survived the cross-user writes unchanged",
    after.data?.article === "alice body",
    `article is ${JSON.stringify(after.data?.article)}`,
  );

  // --- the updated_at trigger keeps its own time
  const beforeTouch = await alice
    .from("documents")
    .select("updated_at")
    .eq("id", docId)
    .maybeSingle();
  await new Promise((r) => setTimeout(r, 1100));
  await alice
    .from("documents")
    .update({ article: "alice body v2", updated_at: "1990-01-01T00:00:00Z" })
    .eq("id", docId);
  const afterTouch = await alice
    .from("documents")
    .select("updated_at")
    .eq("id", docId)
    .maybeSingle();
  check(
    "updated_at trigger overrides a client-supplied value",
    Date.parse(afterTouch.data?.updated_at ?? 0) >
      Date.parse(beforeTouch.data?.updated_at ?? 0),
    `before=${beforeTouch.data?.updated_at} after=${afterTouch.data?.updated_at}`,
  );

  console.log("\ngeneration_events");

  // --- the whole point: a client must not be able to write its own usage
  const selfInsert = await alice
    .from("generation_events")
    .insert({ user_id: idA, kind: "article" });
  check(
    "client cannot insert its own usage row",
    Boolean(selfInsert.error),
    selfInsert.error ? undefined : "insert succeeded — quota is decorative",
  );

  // --- the server can, with the service role
  const serverInsert = await admin
    .from("generation_events")
    .insert({ user_id: idA, kind: "article" });
  check(
    "service role can record usage",
    !serverInsert.error,
    serverInsert.error?.message,
  );

  // --- owner can read their own usage (so the UI can show remaining quota)
  const ownUsage = await alice.from("generation_events").select("id");
  check(
    "owner can read own usage",
    !ownUsage.error && (ownUsage.data ?? []).length === 1,
    ownUsage.error?.message ?? `count=${(ownUsage.data ?? []).length}`,
  );

  // --- but not anyone else's
  const crossUsage = await bob.from("generation_events").select("id");
  check(
    "other user cannot read it",
    !crossUsage.error && (crossUsage.data ?? []).length === 0,
    crossUsage.error?.message ?? `count=${(crossUsage.data ?? []).length}`,
  );

  // --- cascade: deleting the user removes their rows
  await admin.auth.admin.deleteUser(idA);
  const orphans = await admin.from("documents").select("id").eq("user_id", idA);
  check(
    "documents cascade on user delete",
    (orphans.data ?? []).length === 0,
    `${(orphans.data ?? []).length} rows left`,
  );

  await admin.auth.admin.deleteUser(idB);

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(`\nverification aborted: ${error.message}\n`);
  process.exit(1);
});
