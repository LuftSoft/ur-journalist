/**
 * Phase 4 / Direction A verification: proves publish_targets is actually
 * unreachable from a signed-in browser client at the privilege layer (no
 * grant to `authenticated` at all — see 0004_publish_targets.sql), and that
 * lib/publish/store.ts's explicit `user_id` filtering — the thing standing
 * in for RLS on this table, since the service role bypasses RLS — actually
 * isolates users from each other.
 *
 *   node scripts/verify-publish-targets-rls.mjs
 *
 * Reads SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY from the
 * environment, falling back to NEXT_PUBLIC_* names so a configured .env.local
 * works as-is. Requires CREDENTIALS_ENCRYPTION_KEY too, to exercise the same
 * encrypt/decrypt path lib/publish/store.ts uses.
 */
import { createClient } from "@supabase/supabase-js";
import { createCipheriv, randomBytes } from "node:crypto";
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

// Same shape as lib/publish/crypto.ts, reimplemented here rather than
// imported so this script has no dependency on the app's TS build.
function encryptSecret(plaintext, keyB64) {
  const key = Buffer.from(keyB64, "base64");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString("base64");
}

const ENCRYPTION_KEY =
  process.env.CREDENTIALS_ENCRYPTION_KEY ?? randomBytes(32).toString("base64");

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
const EMAIL_A = "pub-rls-alice@example.com";
const EMAIL_B = "pub-rls-bob@example.com";

async function main() {
  console.log(`\npublish_targets RLS verification against ${URL_}\n`);

  const idA = await createUser(EMAIL_A, PASSWORD);
  const idB = await createUser(EMAIL_B, PASSWORD);
  const { client: alice } = await signedInClient(EMAIL_A, PASSWORD);
  const { client: bob } = await signedInClient(EMAIL_B, PASSWORD);

  console.log("publish_targets — privilege layer (authenticated gets no grant at all)");

  const targetId = crypto.randomUUID();
  const row = {
    id: targetId,
    user_id: idA,
    provider: "wordpress",
    name: "alice's blog",
    site_url: "https://alice.example.com",
    username: "alice",
    secret_ciphertext: encryptSecret("app-password-123", ENCRYPTION_KEY),
  };

  const aliceInsert = await alice.from("publish_targets").insert(row);
  check(
    "signed-in client cannot insert (no grant to authenticated)",
    Boolean(aliceInsert.error),
    aliceInsert.error ? undefined : "insert succeeded — should be impossible",
  );

  const aliceSelect = await alice.from("publish_targets").select("id");
  check(
    "signed-in client cannot select (no grant to authenticated)",
    Boolean(aliceSelect.error),
    aliceSelect.error ? undefined : "select succeeded — should be impossible",
  );

  const bobSelect = await bob.from("publish_targets").select("id");
  check(
    "a different signed-in client cannot select either (privilege denial isn't per-user)",
    Boolean(bobSelect.error),
    bobSelect.error ? undefined : "select succeeded — should be impossible",
  );

  const anonClient = createClient(URL_, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anonSelect = await anonClient.from("publish_targets").select("id");
  check("anonymous client cannot select either", Boolean(anonSelect.error));

  console.log("\npublish_targets — application-layer isolation (service role bypasses RLS)");

  // This is the row lib/publish/store.ts's create() would produce — written
  // with the service role client the way the API route actually does it.
  const insert = await admin.from("publish_targets").insert(row);
  check("service role can insert on the owner's behalf", !insert.error, insert.error?.message);

  // store.list()/getCredentials()/remove() all filter `.eq("user_id", userId)`
  // explicitly. Simulate Bob's store instance reading the table exactly the
  // way createPublishTargetStore(bobId) would — service role client, scoped
  // by a hardcoded user_id filter — to prove the filter is what's carrying
  // the isolation, not a policy the DB enforces on its own.
  const bobsView = await admin
    .from("publish_targets")
    .select("id")
    .eq("id", targetId)
    .eq("user_id", idB);
  check(
    "store scoped to the other user's id does not see the row",
    !bobsView.error && (bobsView.data ?? []).length === 0,
    bobsView.error?.message,
  );

  const alicesView = await admin
    .from("publish_targets")
    .select("id, secret_ciphertext")
    .eq("id", targetId)
    .eq("user_id", idA)
    .maybeSingle();
  check(
    "store scoped to the owner's id sees the row",
    !alicesView.error && alicesView.data?.id === targetId,
    alicesView.error?.message,
  );
  check(
    "secret is stored as ciphertext, not plaintext",
    typeof alicesView.data?.secret_ciphertext === "string" &&
      !alicesView.data.secret_ciphertext.includes("app-password-123"),
  );

  const bobsDelete = await admin
    .from("publish_targets")
    .delete()
    .eq("id", targetId)
    .eq("user_id", idB)
    .select("id");
  check(
    "delete scoped to the other user's id deletes nothing",
    !bobsDelete.error && (bobsDelete.data ?? []).length === 0,
    bobsDelete.error?.message,
  );

  const stillThere = await admin
    .from("publish_targets")
    .select("id")
    .eq("id", targetId)
    .maybeSingle();
  check(
    "row survived the cross-user-scoped delete attempt",
    stillThere.data?.id === targetId,
  );

  const beforeTouch = await admin
    .from("publish_targets")
    .select("updated_at")
    .eq("id", targetId)
    .maybeSingle();
  await new Promise((r) => setTimeout(r, 1100));
  await admin
    .from("publish_targets")
    .update({ name: "renamed", updated_at: "1990-01-01T00:00:00Z" })
    .eq("id", targetId);
  const afterTouch = await admin
    .from("publish_targets")
    .select("updated_at")
    .eq("id", targetId)
    .maybeSingle();
  check(
    "updated_at trigger overrides a client-supplied value",
    Date.parse(afterTouch.data?.updated_at ?? 0) > Date.parse(beforeTouch.data?.updated_at ?? 0),
    `before=${beforeTouch.data?.updated_at} after=${afterTouch.data?.updated_at}`,
  );

  const ownDelete = await admin
    .from("publish_targets")
    .delete()
    .eq("id", targetId)
    .eq("user_id", idA)
    .select("id");
  check(
    "delete scoped to the owner's id deletes the row",
    !ownDelete.error && (ownDelete.data ?? []).length === 1,
    ownDelete.error?.message,
  );

  // --- cascade: deleting the user removes their rows
  const cascadeId = crypto.randomUUID();
  await admin.from("publish_targets").insert({ ...row, id: cascadeId });
  await admin.auth.admin.deleteUser(idA);
  const orphans = await admin.from("publish_targets").select("id").eq("id", cascadeId);
  check(
    "publish_targets cascade on user delete",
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
