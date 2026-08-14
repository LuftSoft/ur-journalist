import { createApiKeyStore, requireApiKeyManagementUser } from "@/lib/api-keys";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Revoke, not delete — see the migration's comment on `revoked_at`. */
export async function DELETE(
  _req: Request,
  ctx: RouteContext<"/api/keys/[id]">,
) {
  const auth = await requireApiKeyManagementUser();
  if (!auth.ok) return auth.response;

  const { id } = await ctx.params;
  const store = createApiKeyStore(auth.userId);
  await store.revoke(id);

  return new Response(null, { status: 204 });
}
