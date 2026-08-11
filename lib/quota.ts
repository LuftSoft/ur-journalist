import { adminSupabase } from "./supabase/admin";
import {
  articleLimit,
  checkRateLimit,
  type RateLimitResult,
} from "./rate-limit";

export type QuotaResult = RateLimitResult & { scope: "user" | "ip" };

const DAY_MS = 24 * 60 * 60 * 1000;

function signedInLimit(): number {
  const parsed = Number.parseInt(
    process.env.RATE_LIMIT_PER_DAY_SIGNED_IN ?? "",
    10,
  );
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 25;
}

/**
 * Signed-in visitors get a higher daily ceiling than anonymous ones. That gap
 * is the entire reason anyone signs up for a free tool, so it wants to be
 * visible in the UI, not just enforced here.
 */
async function userQuota(userId: string): Promise<QuotaResult | null> {
  const supabase = adminSupabase();
  if (!supabase) return null;

  const limit = signedInLimit();
  const since = new Date(Date.now() - DAY_MS);

  const { data, error } = await supabase
    .from("generation_events")
    .select("created_at")
    .eq("user_id", userId)
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: true })
    .limit(limit + 1);

  // Never fail a request because usage accounting is down — fall back to the
  // IP limit rather than locking out a paying-attention user.
  if (error || !data) return null;

  const used = data.length;
  const oldest = data[0]?.created_at;

  return {
    scope: "user",
    success: used < limit,
    limit,
    remaining: Math.max(0, limit - used),
    reset: oldest ? Date.parse(oldest) + DAY_MS : Date.now() + DAY_MS,
  };
}

export async function checkQuota(
  req: Request,
  userId: string | null,
): Promise<QuotaResult> {
  if (userId) {
    const quota = await userQuota(userId);
    if (quota) return quota;
  }
  const result = await checkRateLimit(req, {
    namespace: "generate",
    limit: articleLimit(),
  });
  return { ...result, scope: "ip" };
}

/**
 * Records an attempt, not a success: the model call can still fail afterwards.
 * Deliberate — on a public endpoint, over-counting is a cheaper mistake than
 * letting a retry loop bill you.
 */
export async function recordUsage(
  userId: string | null,
  kind: string,
): Promise<void> {
  if (!userId) return;
  const supabase = adminSupabase();
  if (!supabase) return;

  const { error } = await supabase
    .from("generation_events")
    .insert({ user_id: userId, kind });

  if (error) {
    console.error("[quota] failed to record usage:", error.message);
  }
}
