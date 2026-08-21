import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { currentUserId } from "@/lib/supabase/server";
import { loadUsageSummary, type UsageDay, type UsageKind } from "@/lib/usage";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("usage");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: { canonical: "/app/usage" },
  };
}

/**
 * Server-rendered SVG, no client JS — nothing here is interactive, so there
 * is nothing a "use client" boundary would buy, only cost. 30 evenly spaced
 * bars, height proportional to that day's count.
 */
function DayChart({
  days,
  t,
}: {
  days: UsageDay[];
  t: Awaited<ReturnType<typeof getTranslations<"usage">>>;
}) {
  const max = Math.max(1, ...days.map((day) => day.count));
  const width = 600;
  const height = 120;
  const gap = 3;
  const barWidth = width / days.length - gap;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-28 w-full"
      role="img"
      aria-label={t("chartAriaLabel", { days: days.length })}
    >
      {days.map((day, index) => {
        const barHeight = day.count === 0 ? 2 : Math.max(3, (day.count / max) * (height - 4));
        // A single computed string, not several JSX expression children on
        // their own lines — SVG text content is whitespace-significant
        // (unlike HTML), and multiple children here reproduced a hydration
        // mismatch every load: the server and client SVG serializers didn't
        // agree on the whitespace around the interpolated line breaks.
        const label = t("dayTooltip", { date: day.date, count: day.count });
        return (
          <rect
            key={day.date}
            x={index * (barWidth + gap)}
            y={height - barHeight}
            width={barWidth}
            height={barHeight}
            rx={1.5}
            className={day.count === 0 ? "fill-ink-800" : "fill-accent"}
          >
            <title>{label}</title>
          </rect>
        );
      })}
    </svg>
  );
}

function KindRow({
  item,
  total,
  t,
}: {
  item: UsageKind;
  total: number;
  t: Awaited<ReturnType<typeof getTranslations<"usage">>>;
}) {
  const share = total > 0 ? Math.round((item.count / total) * 100) : 0;
  return (
    <li className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-sm text-ink-200">
          {t.has(`kindLabel.${item.kind}`) ? t(`kindLabel.${item.kind}`) : item.kind}
        </span>
        <span className="shrink-0 font-mono text-xs text-ink-500">{item.count}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-850">
        <div className="h-full rounded-full bg-accent-dim" style={{ width: `${share}%` }} />
      </div>
    </li>
  );
}

/**
 * Direction F, v1 (docs/growth-directions-ii.md). Reads generation_events —
 * already being written since Phase 2 — through lib/usage.ts. No new table,
 * no client fetch: a plain server component reading Supabase directly, since
 * the page and the data live on the same request with nothing to refresh
 * live and nothing to reuse this read from yet.
 */
export default async function UsagePage() {
  const t = await getTranslations("usage");
  const userId = await currentUserId();

  if (!userId) {
    return (
      <main id="main" className="mx-auto w-full max-w-2xl px-5 py-16 sm:px-8">
        <h1 className="text-2xl font-semibold tracking-tight text-ink-200">{t("heading")}</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-400">
          {t("signInPrefix")}{" "}
          <Link href="/app" className="text-accent underline underline-offset-2">
            {t("theWriter")}
          </Link>{" "}
          {t("signInSuffix")}
        </p>
      </main>
    );
  }

  const summary = await loadUsageSummary(userId);

  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-5 py-16 sm:px-8">
      <h1 className="text-2xl font-semibold tracking-tight text-ink-200">{t("heading")}</h1>
      <p className="mt-2 text-sm text-ink-400">
        {summary
          ? t("generationsSummary", { count: summary.total, days: summary.windowDays })
          : t("notAvailable")}
      </p>

      {summary ? (
        <div className="mt-8 flex flex-col gap-6">
          <section className="surface p-5">
            <h2 className="mb-4 text-xs font-medium uppercase tracking-wider text-accent">
              {t("perDay")}
            </h2>
            <DayChart days={summary.byDay} t={t} />
            <div className="mt-2 flex justify-between text-[0.7rem] text-ink-600">
              <span>{summary.byDay[0]?.date}</span>
              <span>{summary.byDay[summary.byDay.length - 1]?.date}</span>
            </div>
          </section>

          <section className="surface p-5">
            <h2 className="mb-4 text-xs font-medium uppercase tracking-wider text-accent">
              {t("byKind")}
            </h2>
            {summary.byKind.length > 0 ? (
              <ul className="flex flex-col gap-3">
                {summary.byKind.map((item) => (
                  <KindRow key={item.kind} item={item} total={summary.total} t={t} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-400">
                {t("noGenerationsYetPrefix")}{" "}
                <Link href="/app" className="text-accent underline underline-offset-2">
                  {t("theWriter")}
                </Link>
                .
              </p>
            )}
          </section>
        </div>
      ) : null}
    </main>
  );
}
