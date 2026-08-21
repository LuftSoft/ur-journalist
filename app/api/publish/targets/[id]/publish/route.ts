import { getTranslations } from "next-intl/server";
import {
  createPublishTargetStore,
  getPublisher,
  PublishDraftRequestSchema,
  requirePublishUser,
} from "@/lib/publish";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * No `republish` tracking yet — the client doesn't have anywhere to persist
 * `remoteId` (that needs a `documents` column, Task 4 in
 * docs/growth-directions.md, not built this pass). Every call today is a
 * fresh create unless the caller happens to pass a remoteId it got from a
 * previous response itself. Worth knowing before wiring a "Publish" button
 * up to an automatic retry.
 */
export async function POST(
  req: Request,
  ctx: RouteContext<"/api/publish/targets/[id]/publish">,
) {
  const auth = await requirePublishUser();
  if (!auth.ok) return auth.response;

  const t = await getTranslations({ locale: "en", namespace: "errors" });

  const body = await req.json().catch(() => null);
  const parsed = PublishDraftRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: t("invalidRequest"), issues: parsed.error.issues },
      { status: 400 },
    );
  }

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

  try {
    const result = await publisher.publish({
      article: { title: parsed.data.title, markdown: parsed.data.markdown },
      credentials,
      mode: parsed.data.mode,
      remoteId: parsed.data.remoteId,
    });
    return Response.json(result);
  } catch (caught) {
    return Response.json(
      { error: caught instanceof Error ? caught.message : t("publishFailed") },
      { status: 502 },
    );
  }
}
