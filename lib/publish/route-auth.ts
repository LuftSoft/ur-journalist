import { getTranslations } from "next-intl/server";
import { currentUserId } from "@/lib/supabase/server";

type AuthOk = { ok: true; userId: string };
type AuthFail = { ok: false; response: Response };

/**
 * Every publish-target route needs a signed-in user — no anonymous path, the
 * same call B1 made for brand voices and for the same reason: a connected
 * CMS credential is meant to be reused across sessions, which only an
 * account can do. Unlike `guard()`, there's no kill switch or quota here —
 * connecting/disconnecting a site doesn't spend model budget.
 */
export async function requirePublishUser(): Promise<AuthOk | AuthFail> {
  const userId = await currentUserId();
  if (!userId) {
    const t = await getTranslations({ locale: "en", namespace: "errors" });
    return {
      ok: false,
      response: Response.json(
        { error: t("signInToManageSites") },
        { status: 401 },
      ),
    };
  }
  return { ok: true, userId };
}
