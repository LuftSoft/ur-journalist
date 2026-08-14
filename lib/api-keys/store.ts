import { adminSupabase } from "@/lib/supabase/admin";
import { generateApiKey, hashApiKey } from "./crypto";

/** Safe to send to the browser — never includes key_hash. */
export type ApiKey = {
  id: string;
  name: string;
  prefix: string;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
};

type ApiKeyRow = {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

const METADATA_COLUMNS = "id, name, prefix, created_at, last_used_at, revoked_at";

function toTimestamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function toApiKey(row: ApiKeyRow): ApiKey {
  return {
    id: row.id,
    name: row.name || "Untitled key",
    prefix: row.prefix,
    createdAt: toTimestamp(row.created_at),
    lastUsedAt: row.last_used_at ? toTimestamp(row.last_used_at) : null,
    revokedAt: row.revoked_at ? toTimestamp(row.revoked_at) : null,
  };
}

export interface ApiKeyStore {
  list(): Promise<ApiKey[]>;
  /** Returns the plaintext secret alongside the row — the only time it ever exists outside this function's stack frame. */
  create(name: string): Promise<{ key: ApiKey; secret: string }>;
  revoke(id: string): Promise<void>;
}

/**
 * `api_keys` grants `authenticated` nothing at all (see the migration) —
 * every method here uses the service-role client and filters `user_id`
 * explicitly, the same shape lib/publish/store.ts uses and for the same
 * reason: the service role bypasses RLS, so ownership has to be enforced in
 * the query, not assumed from a policy.
 */
export function createApiKeyStore(userId: string): ApiKeyStore {
  function client() {
    const supabase = adminSupabase();
    if (!supabase) {
      throw new Error("Supabase is not configured — API keys require accounts to be enabled.");
    }
    return supabase;
  }

  return {
    async list() {
      const { data, error } = await client()
        .from("api_keys")
        .select(METADATA_COLUMNS)
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

      if (error) throw new Error(error.message);
      return (data as ApiKeyRow[]).map(toApiKey);
    },

    async create(name) {
      const generated = generateApiKey();
      const { data, error } = await client()
        .from("api_keys")
        .insert({
          user_id: userId,
          name,
          prefix: generated.prefix,
          key_hash: generated.hash,
        })
        .select(METADATA_COLUMNS)
        .single();

      if (error) throw new Error(error.message);
      return { key: toApiKey(data as ApiKeyRow), secret: generated.key };
    },

    async revoke(id) {
      const { error } = await client()
        .from("api_keys")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", userId)
        .is("revoked_at", null);

      if (error) throw new Error(error.message);
    },
  };
}

/**
 * Resolves a bearer token to its owning user — looked up by hash across
 * every user's keys, which is why this is a free function rather than an
 * `ApiKeyStore` method: a store is always scoped to one `user_id` up front,
 * but auth doesn't know the user yet. That's the entire point of resolving
 * the key in the first place.
 */
export async function resolveApiKey(
  rawKey: string,
): Promise<{ userId: string; keyId: string } | null> {
  const supabase = adminSupabase();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("api_keys")
    .select("id, user_id")
    .eq("key_hash", hashApiKey(rawKey))
    .is("revoked_at", null)
    .maybeSingle();

  if (error || !data) return null;

  // Fire-and-forget: an API call must not wait on a bookkeeping write, and
  // losing one touch under a race or a transient error is harmless — the
  // next call just tries again.
  void supabase
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", data.id);

  return { userId: data.user_id, keyId: data.id };
}
