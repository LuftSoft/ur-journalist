"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import type { SeoMeta } from "@/lib/ai/schemas";
import { cn } from "@/lib/cn";
import { Panel } from "@/components/ui/Panel";

function Row({
  label,
  value,
  limit,
}: {
  label: string;
  value: string;
  limit?: number;
}) {
  const over = limit !== undefined && value.length > limit;
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[0.7rem] font-medium uppercase tracking-wider text-ink-400">
          {label}
        </span>
        {limit !== undefined ? (
          <span
            className={cn(
              "shrink-0 font-mono text-[0.7rem]",
              over ? "text-danger" : "text-ink-600",
            )}
          >
            {value.length}/{limit}
          </span>
        ) : null}
      </div>
      <p className="mt-0.5 break-words text-sm text-ink-200">{value}</p>
    </div>
  );
}

export function SeoPanel({
  seo,
  isLoading,
  error,
  canGenerate,
  onGenerate,
}: {
  seo: SeoMeta | null;
  isLoading: boolean;
  error: string | null;
  canGenerate: boolean;
  onGenerate: () => void;
}) {
  const t = useTranslations("studio.seoPanel");
  return (
    <Panel
      aria-label={t("ariaLabel")}
      title={t("title")}
      action={
        <Button
          variant="secondary"
          size="sm"
          disabled={!canGenerate || isLoading}
          onClick={onGenerate}
        >
          {isLoading ? t("working") : seo ? t("regenerate") : t("generate")}
        </Button>
      }
    >
      <div aria-live="polite">
        {error ? <p className="text-sm text-danger">{error}</p> : null}

        {seo ? (
          <div className="flex flex-col gap-3">
            <Row label={t("metaTitle")} value={seo.metaTitle} limit={60} />
            <Row
              label={t("metaDescription")}
              value={seo.metaDescription}
              limit={155}
            />
            <Row label={t("slug")} value={`/${seo.slug}`} />
            <div className="min-w-0">
              <span className="text-[0.7rem] font-medium uppercase tracking-wider text-ink-400">
                {t("keywords")}
              </span>
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {seo.keywords.map((keyword) => (
                  <li
                    key={keyword}
                    className="rounded-full border border-ink-700 px-2 py-0.5 text-xs text-ink-300"
                  >
                    {keyword}
                  </li>
                ))}
              </ul>
            </div>
            <Row label={t("socialCaption")} value={seo.socialCaption} />
          </div>
        ) : null}

        {!seo && !error ? (
          <p className="text-sm text-ink-400">
            {canGenerate ? t("readyDescription") : t("availableOnceWritten")}
          </p>
        ) : null}
      </div>
    </Panel>
  );
}
