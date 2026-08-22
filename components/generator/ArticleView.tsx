"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useDeferredValue, useMemo, useRef } from "react";
import { Button } from "@/components/ui/Button";
import type { Outline } from "@/lib/ai/schemas";
import { cn } from "@/lib/cn";
import { readingTimeMinutes, wordCount } from "@/lib/markdown";
import { useInkReveal } from "@/lib/use-ink-reveal";

// The markdown pipeline and syntax highlighter are the heaviest modules here
// and contribute nothing to first paint.
const Markdown = dynamic(() => import("@/components/Markdown"), {
  ssr: false,
  loading: () => (
    <div className="space-y-3" aria-hidden="true">
      <div className="h-7 w-2/3 rounded bg-paper-edge" />
      <div className="h-4 w-full rounded bg-paper-edge/70" />
      <div className="h-4 w-11/12 rounded bg-paper-edge/70" />
      <div className="h-4 w-4/5 rounded bg-paper-edge/70" />
    </div>
  ),
});

export function ArticleView({
  markdown,
  isStreaming,
  outline,
  regeneratingIndex,
  onRegenerate,
  missingSections,
  onRewrite,
  toolbar,
}: {
  markdown: string;
  isStreaming: boolean;
  outline: Outline | null;
  regeneratingIndex: number | null;
  onRegenerate: (index: number) => void;
  /** Sections the approved outline has that the article does not. */
  missingSections: number;
  onRewrite: () => void;
  toolbar: React.ReactNode;
}) {
  const t = useTranslations("studio.articleView");
  // The article re-renders on every streamed token. Deferring the value the
  // markdown renderer sees keeps the surrounding controls responsive during a
  // 40-second stream — without this the whole panel feels janky.
  const deferredMarkdown = useDeferredValue(markdown);

  const stats = useMemo(
    () => ({
      words: wordCount(deferredMarkdown),
      minutes: readingTimeMinutes(deferredMarkdown),
    }),
    [deferredMarkdown],
  );

  const busy = isStreaming || regeneratingIndex !== null;

  const articleRef = useRef<HTMLElement>(null);
  useInkReveal(articleRef, busy);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="overflow-hidden rounded-2xl border border-paper-edge bg-paper shadow-[0_1px_2px_rgba(0,0,0,0.3),0_24px_60px_-30px_rgba(0,0,0,0.8)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-paper-edge/70 bg-white/40 px-5 py-2.5">
          <p
            className="font-mono text-[0.7rem] uppercase tracking-wider text-paper-muted"
            aria-live="polite"
          >
            {busy
              ? t("writing")
              : t("wordsAndMinutes", { words: stats.words, minutes: stats.minutes })}
          </p>
          <div className="flex min-w-0 items-center gap-1.5">{toolbar}</div>
        </div>

        <article
          ref={articleRef}
          className={cn(
            "max-h-[min(70vh,900px)] overflow-y-auto px-6 py-7 sm:px-10 sm:py-9",
            busy && "streaming-caret",
          )}
        >
          <Markdown content={deferredMarkdown} streaming={busy} />
        </article>
      </div>

      {/* A stream that ends early still arrives as a clean 200, so without
          this the article just stops mid-sentence and nothing says why. */}
      {missingSections > 0 && !busy ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger/10 px-4 py-3"
        >
          <p className="min-w-0 text-sm text-ink-200">
            <span className="font-medium text-danger">{t("incompleteDraft")}</span>{" "}
            {t("stoppedAfter", {
              written: outline ? outline.sections.length - missingSections : 0,
              total: outline?.sections.length ?? 0,
            })}
          </p>
          <Button variant="secondary" size="sm" onClick={onRewrite}>
            {t("writeItAgain")}
          </Button>
        </div>
      ) : null}

      {outline && !isStreaming && markdown ? (
        <div className="rounded-xl border border-ink-800 bg-ink-900/60 p-3">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-ink-400">
            {t("rewritePrompt")}
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {outline.sections.map((section, index) => (
              <li key={index} className="min-w-0">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={regeneratingIndex !== null}
                  onClick={() => onRegenerate(index)}
                  className="max-w-[18rem]"
                >
                  <span className="truncate">
                    {regeneratingIndex === index ? t("rewriting") : ""}
                    {section.heading}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
