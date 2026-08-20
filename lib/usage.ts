import { serverSupabase } from "@/lib/supabase/server";

/**
 * Direction F, v1 (docs/growth-directions-ii.md) — reads `generation_events`,
 * which `lib/quota.ts`'s `recordUsage()` has been writing one row into per
 * generation attempt since Phase 2. Nothing new is written here; this is
 * only the read side, which is why v1 needed no migration.
 */
const WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type UsageDay = { date: string; count: number };
export type UsageKind = { kind: string; count: number };

export type UsageSummary = {
  windowDays: number;
  total: number;
  /** Oldest to newest, zero-filled — every one of the last 30 days appears
   *  even on days with no calls, so a chart never has to guess a gap. */
  byDay: UsageDay[];
  /** Sorted by count, descending. */
  byKind: UsageKind[];
};

/** UTC calendar day, matching how Postgres serialises `timestamptz` — this
 *  buckets by UTC date, not the visitor's local date. A known simplification
 *  for v1, not a bug: fixing it needs a timezone from somewhere (the request
 *  has none to trust), and the last-30-days *shape* of the chart doesn't
 *  meaningfully change by which side of midnight one day's events land on. */
function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

/**
 * Pure aggregation, deliberately separate from the Supabase fetch below —
 * `serverSupabase()` needs a Next.js request context (it reads cookies), so
 * this is the half that can actually be exercised in a standalone verify
 * script against real rows, the same way this project's other schema
 * changes get checked against a real local Postgres before being called done.
 *
 * `rows` should already be filtered to the window server-side (`loadUsageSummary`
 * does this in the query); this only builds the zero-filled buckets and totals.
 */
export function summarizeGenerationEvents(
  rows: { kind: string; created_at: string }[],
  windowDays: number = WINDOW_DAYS,
): UsageSummary {
  const byDayMap = new Map<string, number>();
  for (let i = windowDays - 1; i >= 0; i--) {
    byDayMap.set(dayKey(new Date(Date.now() - i * DAY_MS).toISOString()), 0);
  }

  const byKindMap = new Map<string, number>();

  for (const row of rows) {
    const day = dayKey(row.created_at);
    if (byDayMap.has(day)) byDayMap.set(day, (byDayMap.get(day) ?? 0) + 1);
    byKindMap.set(row.kind, (byKindMap.get(row.kind) ?? 0) + 1);
  }

  const byDay = Array.from(byDayMap, ([date, count]) => ({ date, count }));
  const byKind = Array.from(byKindMap, ([kind, count]) => ({ kind, count })).sort(
    (a, b) => b.count - a.count,
  );

  return { windowDays, total: rows.length, byDay, byKind };
}

/**
 * Null means "nothing to show" — no Supabase configured, not signed in at
 * the query layer, or the read itself failed. Every case renders the same
 * "not available" state; the caller (the usage page) is what already knows
 * which one it is from `currentUserId()`, so this doesn't need to say.
 */
export async function loadUsageSummary(userId: string): Promise<UsageSummary | null> {
  const supabase = await serverSupabase();
  if (!supabase) return null;

  const since = new Date(Date.now() - WINDOW_DAYS * DAY_MS);

  const { data, error } = await supabase
    .from("generation_events")
    .select("kind, created_at")
    .eq("user_id", userId)
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: true });

  if (error || !data) return null;

  return summarizeGenerationEvents(data as { kind: string; created_at: string }[]);
}
