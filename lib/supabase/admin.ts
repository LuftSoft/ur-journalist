import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseConfig } from "./config";

/**
 * Service-role client. Bypasses row level security, so it must never be
 * imported into anything that runs in the browser — only route handlers.
 *
 * Used for usage accounting: `generation_events` deliberately has no insert
 * policy, because a client that can choose to write its own usage rows can also
 * choose not to, which makes a quota decorative.
 */
let cached: SupabaseClient | null | undefined;

export function adminSupabase(): SupabaseClient | null {
  if (cached !== undefined) return cached;

  const config = supabaseConfig();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!config || !serviceKey) {
    cached = null;
    return null;
  }

  cached = createClient(config.url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}
