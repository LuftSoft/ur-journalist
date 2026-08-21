import { getTranslations } from "next-intl/server";
import { createApiKeyStore, requireApiKeyManagementUser } from "@/lib/api-keys";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 60;

const CreateApiKeySchema = z.object({
  name: z.string().trim().max(80).default(""),
});

export async function GET() {
  const auth = await requireApiKeyManagementUser();
  if (!auth.ok) return auth.response;

  const store = createApiKeyStore(auth.userId);
  const keys = await store.list();
  return Response.json({ keys });
}

/**
 * The plaintext secret is returned exactly once, in this response, and never
 * again — there's no "reveal key" endpoint. If it's lost, the fix is
 * revoking it and creating a new one, the same "shown once" contract
 * docs/growth-directions.md specifies.
 */
export async function POST(req: Request) {
  const auth = await requireApiKeyManagementUser();
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const parsed = CreateApiKeySchema.safeParse(body);
  if (!parsed.success) {
    const t = await getTranslations({ locale: "en", namespace: "errors" });
    return Response.json(
      { error: t("invalidRequest"), issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const store = createApiKeyStore(auth.userId);
  const { key, secret } = await store.create(parsed.data.name);
  return Response.json({ ...key, secret });
}
