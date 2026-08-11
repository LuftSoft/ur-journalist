"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseConfig } from "./config";

// One client per tab. Creating a new one per render would spawn duplicate auth
// listeners and token-refresh timers.
let cached: SupabaseClient | null | undefined;

export function browserSupabase(): SupabaseClient | null {
  if (cached !== undefined) return cached;

  const config = supabaseConfig();
  cached = config
    ? createBrowserClient(config.url, config.anonKey)
    : null;
  return cached;
}
