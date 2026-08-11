/**
 * Supabase is optional.
 *
 * The demo has to keep working for anonymous visitors with no Supabase project
 * configured at all — that is the whole point of the free tier. So every
 * Supabase code path is guarded by this, and the app degrades to localStorage
 * drafts plus IP rate limiting when it returns null.
 *
 * These must be referenced as static `process.env.NEXT_PUBLIC_*` expressions:
 * Next inlines them at build time and a dynamic lookup would come back
 * undefined in the browser.
 */
export type SupabaseConfig = { url: string; anonKey: string };

export function supabaseConfig(): SupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return supabaseConfig() !== null;
}
