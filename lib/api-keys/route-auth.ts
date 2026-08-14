import { currentUserId } from "@/lib/supabase/server";

type AuthOk = { ok: true; userId: string };
type AuthFail = { ok: false; response: Response };

/**
 * For `/api/keys/*` — the signed-in dashboard's own key management, session
 * cookie auth. Not to be confused with `apiKeyGuard` in `./auth.ts`, which
 * authenticates the *public* API itself with a bearer key. No anonymous
 * path, same reasoning as `lib/publish/route-auth.ts`: a key is meant to be
 * created once and reused, which only an account can do.
 */
export async function requireApiKeyManagementUser(): Promise<AuthOk | AuthFail> {
  const userId = await currentUserId();
  if (!userId) {
    return {
      ok: false,
      response: Response.json({ error: "Sign in to manage API keys." }, { status: 401 }),
    };
  }
  return { ok: true, userId };
}
