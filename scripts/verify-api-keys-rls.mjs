/**
 * Phase 4 / Direction C verification: proves api_keys is unreachable from a
 * signed-in browser client at the privilege layer (no grant to
 * `authenticated` at all — see 0006_api_keys.sql), and that
 * lib/api-keys/store.ts's explicit `user_id` filtering actually isolates
 * users from each other, the same shape verify-publish-targets-rls.mjs
 * already proved for publish_targets.
 *
 *   node scripts/verify-api-keys-rls.mjs
 *
 * Reads SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY from the
 * environment, falling back to NEXT_PUBLIC_* names so a configured .env.local
 * works as-is.
 */
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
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

// Same shape as lib/api-keys/crypto.ts, reimplemented here rather than
// imported so this script has no dependency on the app's TS build.
function hashApiKey(key) {
  return createHash("sha256").update(key).digest("hex");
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
const EMAIL_A = "key-rls-alice@example.com";
const EMAIL_B = "key-rls-bob@example.com";

async function main() {
  console.log(`\napi_keys RLS verification against ${URL_}\n`);

  const idA = await createUser(EMAIL_A, PASSWORD);
  const idB = await createUser(EMAIL_B, PASSWORD);
  const { client: alice } = await signedInClient(EMAIL_A, PASSWORD);
  const { client: bob } = await signedInClient(EMAIL_B, PASSWORD);

  console.log("api_keys — privilege layer (authenticated gets no grant at all)");

  const keyId = crypto.randomUUID();
  const plaintextKey = "blw_live_" + crypto.randomUUID().replaceAll("-", "");
  const row = {
    id: keyId,
    user_id: idA,
    name: "alice's key",
    prefix: plaintextKey.slice(0, 17),
    key_hash: hashApiKey(plaintextKey),
  };

  const aliceInsert = await alice.from("api_keys").insert(row);
  check(
    "signed-in client cannot insert (no grant to authenticated)",
    Boolean(aliceInsert.error),
    aliceInsert.error ? undefined : "insert succeeded — should be impossible",
  );

  const aliceSelect = await alice.from("api_keys").select("id");
  check(
    "signed-in client cannot select (no grant to authenticated)",
    Boolean(aliceSelect.error),
    aliceSelect.error ? undefined : "select succeeded — should be impossible",
  );

  const bobSelect = await bob.from("api_keys").select("id");
  check(
    "a different signed-in client cannot select either (privilege denial isn't per-user)",
    Boolean(bobSelect.error),
  );

  const anonClient = createClient(URL_, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anonSelect = await anonClient.from("api_keys").select("id");
  check("anonymous client cannot select either", Boolean(anonSelect.error));

  console.log("\napi_keys — application-layer isolation (service role bypasses RLS)");

  // The row lib/api-keys/store.ts's create() would produce.
  const insert = await admin.from("api_keys").insert(row);
  check("service role can insert on the owner's behalf", !insert.error, insert.error?.message);

  const duplicateHash = await admin.from("api_keys").insert({
    ...row,
    id: crypto.randomUUID(),
  });
  check(
    "key_hash unique index rejects a duplicate hash",
    Boolean(duplicateHash.error),
    duplicateHash.error ? undefined : "duplicate insert succeeded — should be impossible",
  );

  // resolveApiKey()'s exact query shape: look up by hash, ignore revoked.
  const resolve = await admin
    .from("api_keys")
    .select("id, user_id")
    .eq("key_hash", hashApiKey(plaintextKey))
    .is("revoked_at", null)
    .maybeSingle();
  check(
    "resolveApiKey()'s query finds the right user for a valid key",
    !resolve.error && resolve.data?.id === keyId && resolve.data?.user_id === idA,
    resolve.error?.message,
  );

  // store scoped to another user's id (the shape createApiKeyStore(bobId)
  // would use) must not see or touch alice's key.
  const bobsView = await admin
    .from("api_keys")
    .select("id")
    .eq("id", keyId)
    .eq("user_id", idB);
  check(
    "store scoped to the other user's id does not see the row",
    !bobsView.error && (bobsView.data ?? []).length === 0,
    bobsView.error?.message,
  );

  const bobsRevoke = await admin
    .from("api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", keyId)
    .eq("user_id", idB)
    .is("revoked_at", null)
    .select("id");
  check(
    "revoke scoped to the other user's id revokes nothing",
    !bobsRevoke.error && (bobsRevoke.data ?? []).length === 0,
    bobsRevoke.error?.message,
  );

  const stillActive = await admin
    .from("api_keys")
    .select("revoked_at")
    .eq("id", keyId)
    .maybeSingle();
  check("key survived the cross-user-scoped revoke attempt", stillActive.data?.revoked_at === null);

  // owner's own revoke (the app's actual revoke() path)
  const ownRevoke = await admin
    .from("api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", keyId)
    .eq("user_id", idA)
    .is("revoked_at", null)
    .select("id");
  check(
    "owner can revoke their own key",
    !ownRevoke.error && (ownRevoke.data ?? []).length === 1,
    ownRevoke.error?.message,
  );

  const resolveAfterRevoke = await admin
    .from("api_keys")
    .select("id")
    .eq("key_hash", hashApiKey(plaintextKey))
    .is("revoked_at", null)
    .maybeSingle();
  check(
    "resolveApiKey() no longer finds a revoked key",
    !resolveAfterRevoke.error && resolveAfterRevoke.data === null,
    resolveAfterRevoke.data ? "revoked key still resolves" : resolveAfterRevoke.error?.message,
  );

  const secondRevoke = await admin
    .from("api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", keyId)
    .eq("user_id", idA)
    .is("revoked_at", null) // the guard the app's revoke() relies on
    .select("id");
  check(
    "revoking an already-revoked key is a no-op (revoked_at not overwritten)",
    !secondRevoke.error && (secondRevoke.data ?? []).length === 0,
    secondRevoke.error?.message,
  );

  // --- cascade: deleting the user removes their keys
  const cascadeId = crypto.randomUUID();
  const cascadeKey = "blw_live_" + crypto.randomUUID().replaceAll("-", "");
  await admin.from("api_keys").insert({
    id: cascadeId,
    user_id: idA,
    name: "about to cascade",
    prefix: cascadeKey.slice(0, 17),
    key_hash: hashApiKey(cascadeKey),
  });
  await admin.auth.admin.deleteUser(idA);
  const orphans = await admin.from("api_keys").select("id").eq("id", cascadeId);
  check(
    "api_keys cascade on user delete",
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
