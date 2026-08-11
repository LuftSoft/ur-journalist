import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { supabaseConfig } from "./config";

/**
 * A fresh client per request — never share one across requests, or you leak
 * one visitor's session into another's render.
 */
export async function serverSupabase(): Promise<SupabaseClient | null> {
  const config = supabaseConfig();
  if (!config) return null;

  const cookieStore = await cookies();

  return createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(items) {
        try {
          for (const { name, value, options } of items) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot set cookies. Harmless as long as the
          // middleware is refreshing sessions, which it is.
        }
      },
    },
  });
}

/** The signed-in user's id, or null when anonymous or Supabase is absent. */
export async function currentUserId(): Promise<string | null> {
  const supabase = await serverSupabase();
  if (!supabase) return null;

  // getUser() revalidates against the auth server; getSession() trusts the
  // cookie, which is forgeable. Quota decisions depend on this, so pay the trip.
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user?.id ?? null;
}
