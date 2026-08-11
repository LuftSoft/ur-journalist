"use client";

import { Button } from "@/components/ui/Button";
import type { SeoMeta } from "@/lib/ai/schemas";
import { cn } from "@/lib/cn";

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
  return (
    <section
      aria-label="SEO metadata"
      className="rounded-xl border border-ink-800 bg-ink-900/60 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-accent">
          SEO
        </h2>
        <Button
          variant="secondary"
          size="sm"
          disabled={!canGenerate || isLoading}
          onClick={onGenerate}
        >
          {isLoading ? "Working…" : seo ? "Regenerate" : "Generate"}
        </Button>
      </div>

      <div aria-live="polite">
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}

        {seo ? (
          <div className="mt-3 flex flex-col gap-3">
            <Row label="Meta title" value={seo.metaTitle} limit={60} />
            <Row
              label="Meta description"
              value={seo.metaDescription}
              limit={155}
            />
            <Row label="Slug" value={`/${seo.slug}`} />
            <div className="min-w-0">
              <span className="text-[0.7rem] font-medium uppercase tracking-wider text-ink-400">
                Keywords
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
            <Row label="Social caption" value={seo.socialCaption} />
          </div>
        ) : null}

        {!seo && !error ? (
          <p className="mt-3 text-sm text-ink-400">
            {canGenerate
              ? "Meta title, description, slug and keywords for the finished article."
              : "Available once the article is written."}
          </p>
        ) : null}
      </div>
    </section>
  );
}
