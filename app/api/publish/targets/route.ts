import { getTranslations } from "next-intl/server";
import {
  createPublishTargetStore,
  CreatePublishTargetSchema,
  getPublisher,
  requirePublishUser,
  type Credentials,
} from "@/lib/publish";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  const auth = await requirePublishUser();
  if (!auth.ok) return auth.response;

  const store = createPublishTargetStore(auth.userId);
  const targets = await store.list();
  return Response.json({ targets });
}

/**
 * Verifies before saving, not after. Credentials are entered once and used
 * later — discovering they're wrong at publish time, with an article already
 * written, is the worst possible moment. See docs/growth-directions.md's
 * note on why `verify()` is not optional politeness.
 */
export async function POST(req: Request) {
  const auth = await requirePublishUser();
  if (!auth.ok) return auth.response;

  const t = await getTranslations({ locale: "en", namespace: "errors" });

  const body = await req.json().catch(() => null);
  const parsed = CreatePublishTargetSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: t("invalidRequest"), issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const publisher = getPublisher(parsed.data.provider);
  if (!publisher) {
    return Response.json(
      { error: t("providerNotSupported", { provider: parsed.data.provider }) },
      { status: 400 },
    );
  }

  const credentials: Credentials = {
    provider: parsed.data.provider,
    siteUrl: parsed.data.siteUrl,
    username: parsed.data.username,
    secret: parsed.data.secret,
  };

  const verified = await publisher.verify(credentials);
  if (!verified.ok) {
    return Response.json({ error: verified.reason }, { status: 400 });
  }

  const store = createPublishTargetStore(auth.userId);
  const target = await store.create({
    provider: parsed.data.provider,
    name: parsed.data.name || parsed.data.siteUrl,
    siteUrl: parsed.data.siteUrl,
    username: parsed.data.username,
    secret: parsed.data.secret,
  });
  await store.recordVerification(target.id, verified);

  return Response.json({
    ...target,
    lastVerifiedAt: Date.now(),
    lastVerifyError: null,
  });
}
