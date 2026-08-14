import { createPublishTargetStore, requirePublishUser } from "@/lib/publish";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Disconnect. Actually deletes the row — no soft "disabled" state to leak the secret from later. */
export async function DELETE(
  _req: Request,
  ctx: RouteContext<"/api/publish/targets/[id]">,
) {
  const auth = await requirePublishUser();
  if (!auth.ok) return auth.response;

  const { id } = await ctx.params;
  const store = createPublishTargetStore(auth.userId);
  await store.remove(id);

  return new Response(null, { status: 204 });
}
