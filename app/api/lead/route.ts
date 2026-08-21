import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import { adminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const CONTACT = "tanngoc.dev@gmail.com";

const LeadSchema = z.object({
  email: z.string().trim().email().max(200),
  context: z.string().trim().max(500).default(""),
});

export async function POST(req: Request) {
  const t = await getTranslations({ locale: "en", namespace: "errors" });

  // An unauthenticated write endpoint is a spam target. Its own namespace, so
  // filling in a form can never eat someone's article budget.
  const limit = await checkRateLimit(req, { namespace: "lead", limit: 5 });
  if (!limit.success) {
    return Response.json(
      { error: t("tooManyAttempts", { contact: CONTACT }) },
      { status: 429 },
    );
  }

  const parsed = LeadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: t("invalidEmail") },
      { status: 400 },
    );
  }

  const supabase = adminSupabase();
  if (!supabase) {
    // No database configured. Say so plainly rather than showing a success
    // state for a lead that went nowhere.
    return Response.json(
      { error: t("couldNotSaveHere", { contact: CONTACT }) },
      { status: 503 },
    );
  }

  const { error } = await supabase.from("leads").insert({
    email: parsed.data.email,
    context: parsed.data.context || null,
    source: "chat-widget",
  });

  if (error) {
    console.error("[lead] insert failed:", error.message);
    return Response.json(
      { error: t("couldNotSave", { contact: CONTACT }) },
      { status: 500 },
    );
  }

  return Response.json({ ok: true });
}
