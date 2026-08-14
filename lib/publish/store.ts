import { adminSupabase } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "./crypto";
import type { Credentials, PublishProvider, VerifyResult } from "./types";

/** Safe to send to the browser — never includes the secret. */
export type PublishTarget = {
  id: string;
  provider: PublishProvider;
  name: string;
  siteUrl: string;
  username: string;
  createdAt: number;
  updatedAt: number;
  lastVerifiedAt: number | null;
  lastVerifyError: string | null;
};

type PublishTargetRow = {
  id: string;
  provider: PublishProvider;
  name: string;
  site_url: string;
  username: string;
  created_at: string;
  updated_at: string;
  last_verified_at: string | null;
  last_verify_error: string | null;
};

type PublishTargetRowWithSecret = PublishTargetRow & { secret_ciphertext: string };

const METADATA_COLUMNS =
  "id, provider, name, site_url, username, created_at, updated_at, last_verified_at, last_verify_error";

function toTimestamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function toPublishTarget(row: PublishTargetRow): PublishTarget {
  return {
    id: row.id,
    provider: row.provider,
    name: row.name || "Untitled site",
    siteUrl: row.site_url,
    username: row.username,
    createdAt: toTimestamp(row.created_at),
    updatedAt: toTimestamp(row.updated_at),
    lastVerifiedAt: row.last_verified_at ? toTimestamp(row.last_verified_at) : null,
    lastVerifyError: row.last_verify_error,
  };
}

export interface PublishTargetStore {
  list(): Promise<PublishTarget[]>;
  create(input: {
    provider: PublishProvider;
    name: string;
    siteUrl: string;
    username: string;
    secret: string;
  }): Promise<PublishTarget>;
  remove(id: string): Promise<void>;
  /**
   * Decrypted credentials for one publish/verify call. Server-only callers
   * only — the whole reason this exists as its own method rather than a field
   * on `PublishTarget` is so no code path can accidentally hand a secret to
   * the browser by returning the wrong object.
   */
  getCredentials(id: string): Promise<Credentials | null>;
  recordVerification(id: string, result: VerifyResult): Promise<void>;
}

/**
 * `publish_targets` grants `authenticated` nothing at all (see the
 * migration) — the service role client used here bypasses RLS entirely, so
 * unlike lib/store/supabase.ts and lib/brand-voice/store.ts, ownership is
 * **not** enforced by a policy. Every method below filters `user_id`
 * explicitly, the same way lib/quota.ts's userQuota() has to. Dropping any of
 * those `.eq("user_id", userId)` calls would let one signed-in user read or
 * publish through another user's connected site.
 *
 * Server-only: imports `adminSupabase`, which must never reach a client
 * component.
 */
export function createPublishTargetStore(userId: string): PublishTargetStore {
  function client() {
    const supabase = adminSupabase();
    if (!supabase) {
      throw new Error(
        "Supabase is not configured — publish targets require accounts to be enabled.",
      );
    }
    return supabase;
  }

  return {
    async list() {
      const { data, error } = await client()
        .from("publish_targets")
        .select(METADATA_COLUMNS)
        .eq("user_id", userId)
        .order("updated_at", { ascending: false });

      if (error) throw new Error(error.message);
      return (data as PublishTargetRow[]).map(toPublishTarget);
    },

    async create(input) {
      const { data, error } = await client()
        .from("publish_targets")
        .insert({
          user_id: userId,
          provider: input.provider,
          name: input.name,
          site_url: input.siteUrl,
          username: input.username,
          secret_ciphertext: encryptSecret(input.secret),
        })
        .select(METADATA_COLUMNS)
        .single();

      if (error) throw new Error(error.message);
      return toPublishTarget(data as PublishTargetRow);
    },

    async remove(id) {
      const { error } = await client()
        .from("publish_targets")
        .delete()
        .eq("id", id)
        .eq("user_id", userId);

      if (error) throw new Error(error.message);
    },

    async getCredentials(id) {
      const { data, error } = await client()
        .from("publish_targets")
        .select(`${METADATA_COLUMNS}, secret_ciphertext`)
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!data) return null;

      const row = data as PublishTargetRowWithSecret;
      return {
        provider: row.provider,
        siteUrl: row.site_url,
        username: row.username,
        secret: decryptSecret(row.secret_ciphertext),
      };
    },

    async recordVerification(id, result) {
      const { error } = await client()
        .from("publish_targets")
        .update({
          last_verified_at: new Date().toISOString(),
          last_verify_error: result.ok ? null : result.reason,
        })
        .eq("id", id)
        .eq("user_id", userId);

      if (error) throw new Error(error.message);
    },
  };
}
