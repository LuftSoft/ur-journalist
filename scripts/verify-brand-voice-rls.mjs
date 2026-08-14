/**
 * Phase 4 / Direction B1 verification: proves the RLS policies in
 * supabase/migrations/0003_brand_voices.sql actually hold against real
 * requests, the same way scripts/verify-rls.mjs does for documents.
 *
 *   node scripts/verify-brand-voice-rls.mjs
 *
 * Reads SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY from the
 * environment, falling back to NEXT_PUBLIC_* names so a configured .env.local
 * works as-is.
 */
import { createClient } from "@supabase/supabase-js";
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

async function signedInClient(email, password) {
  const client = createClient(URL_, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return { client, userId: data.user.id };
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

const PASSWORD = "verify-rls-password-123";
const EMAIL_A = "bv-rls-alice@example.com";
const EMAIL_B = "bv-rls-bob@example.com";

const SAMPLE_PROFILE = {
  averageSentenceLength: "medium",
  person: "first-singular",
  formality: 3,
  vocabulary: ["ship", "iterate"],
  bannedWords: ["synergy"],
  structuralHabits: ["opens with a question"],
  exampleOpenings: ["Here's what actually happened."],
};

async function main() {
  console.log(`\nbrand_voices RLS verification against ${URL_}\n`);

  const idA = await createUser(EMAIL_A, PASSWORD);
  const idB = await createUser(EMAIL_B, PASSWORD);
  const { client: alice } = await signedInClient(EMAIL_A, PASSWORD);
  const { client: bob } = await signedInClient(EMAIL_B, PASSWORD);

  console.log("brand_voices");

  const voiceId = crypto.randomUUID();
  const insert = await alice.from("brand_voices").insert({
    id: voiceId,
    user_id: idA,
    name: "alice's voice",
    profile: SAMPLE_PROFILE,
  });
  check("owner can insert own brand voice", !insert.error, insert.error?.message);

  const forged = await alice.from("brand_voices").insert({
    id: crypto.randomUUID(),
    user_id: idB,
    name: "forged",
    profile: SAMPLE_PROFILE,
  });
  check("cannot insert a brand voice owned by another user", Boolean(forged.error));

  const ownRead = await alice
    .from("brand_voices")
    .select("id, name, profile")
    .eq("id", voiceId)
    .maybeSingle();
  check(
    "owner can read own brand voice",
    !ownRead.error && ownRead.data?.id === voiceId,
    ownRead.error?.message,
  );
  // jsonb does not preserve key order, so compare sorted-key JSON rather than
  // raw strings — a reordered-but-identical object is not a real failure.
  const stableJson = (value) => JSON.stringify(value, Object.keys(value).sort());
  check(
    "profile round-trips through jsonb unchanged",
    stableJson(ownRead.data?.profile ?? {}) === stableJson(SAMPLE_PROFILE),
    JSON.stringify(ownRead.data?.profile),
  );

  const crossRead = await bob
    .from("brand_voices")
    .select("id")
    .eq("id", voiceId)
    .maybeSingle();
  check(
    "other user cannot read it",
    !crossRead.error && crossRead.data === null,
    crossRead.data ? "row was visible" : crossRead.error?.message,
  );

  const crossList = await bob.from("brand_voices").select("id");
  check(
    "other user's list does not include it",
    !crossList.error && !(crossList.data ?? []).some((r) => r.id === voiceId),
    crossList.error?.message,
  );

  const crossUpdate = await bob
    .from("brand_voices")
    .update({ name: "hijacked" })
    .eq("id", voiceId)
    .select("id");
  check(
    "other user cannot update it",
    !crossUpdate.error && (crossUpdate.data ?? []).length === 0,
    crossUpdate.error?.message,
  );

  const crossDelete = await bob
    .from("brand_voices")
    .delete()
    .eq("id", voiceId)
    .select("id");
  check(
    "other user cannot delete it",
    !crossDelete.error && (crossDelete.data ?? []).length === 0,
    crossDelete.error?.message,
  );

  const after = await alice
    .from("brand_voices")
    .select("name")
    .eq("id", voiceId)
    .maybeSingle();
  check(
    "brand voice survived the cross-user writes unchanged",
    after.data?.name === "alice's voice",
    `name is ${JSON.stringify(after.data?.name)}`,
  );

  // --- the owner's own update (upsert path the app actually uses) works
  const ownUpsert = await alice.from("brand_voices").upsert(
    { id: voiceId, user_id: idA, name: "alice's voice v2", profile: SAMPLE_PROFILE },
    { onConflict: "id" },
  );
  check("owner can upsert (edit) their own voice", !ownUpsert.error, ownUpsert.error?.message);

  const beforeTouch = await alice
    .from("brand_voices")
    .select("updated_at")
    .eq("id", voiceId)
    .maybeSingle();
  await new Promise((r) => setTimeout(r, 1100));
  await alice
    .from("brand_voices")
    .update({ name: "alice's voice v3", updated_at: "1990-01-01T00:00:00Z" })
    .eq("id", voiceId);
  const afterTouch = await alice
    .from("brand_voices")
    .select("updated_at")
    .eq("id", voiceId)
    .maybeSingle();
  check(
    "updated_at trigger overrides a client-supplied value",
    Date.parse(afterTouch.data?.updated_at ?? 0) > Date.parse(beforeTouch.data?.updated_at ?? 0),
    `before=${beforeTouch.data?.updated_at} after=${afterTouch.data?.updated_at}`,
  );

  // --- owner can delete their own voice (the app's "remove" path)
  const ownDelete = await alice.from("brand_voices").delete().eq("id", voiceId).select("id");
  check(
    "owner can delete their own voice",
    !ownDelete.error && (ownDelete.data ?? []).length === 1,
    ownDelete.error?.message,
  );

  // --- cascade: deleting the user removes their rows
  const cascadeId = crypto.randomUUID();
  await admin
    .from("brand_voices")
    .insert({ id: cascadeId, user_id: idA, name: "about to cascade", profile: SAMPLE_PROFILE });
  await admin.auth.admin.deleteUser(idA);
  const orphans = await admin.from("brand_voices").select("id").eq("id", cascadeId);
  check(
    "brand_voices cascade on user delete",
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
