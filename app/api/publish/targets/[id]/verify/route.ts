import { getTranslations } from "next-intl/server";
import { createPublishTargetStore, getPublisher, requirePublishUser } from "@/lib/publish";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Re-test a saved connection without asking the user to re-enter the secret
 * — decrypts it server-side for the duration of this call only, same as a
 * publish would. Never sent back to the client.
 */
export async function POST(
  _req: Request,
  ctx: RouteContext<"/api/publish/targets/[id]/verify">,
) {
  const auth = await requirePublishUser();
  if (!auth.ok) return auth.response;

  const t = await getTranslations({ locale: "en", namespace: "errors" });

  const { id } = await ctx.params;
  const store = createPublishTargetStore(auth.userId);

  const credentials = await store.getCredentials(id);
  if (!credentials) {
    return Response.json({ error: t("publishTargetNotFound") }, { status: 404 });
  }

  const publisher = getPublisher(credentials.provider);
  if (!publisher) {
    return Response.json(
      { error: t("providerNotSupported", { provider: credentials.provider }) },
      { status: 400 },
    );
  }

  const result = await publisher.verify(credentials);
  await store.recordVerification(id, result);

  if (!result.ok) {
    return Response.json({ verified: false, error: result.reason });
  }
  return Response.json({ verified: true, lastVerifiedAt: Date.now() });
}
