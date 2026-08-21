"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import { REPURPOSE_CHANNELS, type RepurposeChannel, type RepurposeResult } from "@/lib/ai/schemas";
import { cn } from "@/lib/cn";

// Message-key suffixes for "studio.repurposePanel.channel" — the schema's own
// union values ("x-thread", "email-teaser") aren't valid dotted key segments.
const CHANNEL_KEY: Record<RepurposeChannel, string> = {
  "x-thread": "xThread",
  linkedin: "linkedin",
  facebook: "facebook",
  "email-teaser": "emailTeaser",
};

/** One-shot "Copied" flash, same shape ExportBar's copy button already uses. */
function CopyButton({ text }: { text: string }) {
  const tCommon = useTranslations("common");
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard denied (insecure context or permissions) — nothing else
      // to fall back to here, same as ExportBar's own copy button.
    }
  }

  return (
    <Button variant="secondary" size="sm" onClick={copy} className="shrink-0">
      <span aria-live="polite">{copied ? tCommon("copied") : tCommon("copy")}</span>
    </Button>
  );
}

function ResultBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-ink-800 bg-ink-900/60 p-3">
      <p className="mb-2 text-[0.7rem] font-medium uppercase tracking-wider text-ink-500">
        {label}
      </p>
      {children}
    </div>
  );
}

/**
 * Direction D (docs/growth-directions-ii.md). Same "only visible once the
 * article is written" gating as SeoPanel, and the same step in the studio.
 *
 * Channel selection is local, ephemeral UI state — the result itself is not
 * persisted to the draft (see the doc's "Decisions" note: regenerating is
 * one cheap fast-tier call, not worth a schema column in v1), so there is
 * nothing here Studio needs to own across a draft switch beyond resetting it.
 */
export function RepurposePanel({
  result,
  isLoading,
  error,
  canGenerate,
  onGenerate,
}: {
  result: RepurposeResult | null;
  isLoading: boolean;
  error: string | null;
  canGenerate: boolean;
  onGenerate: (channels: RepurposeChannel[]) => void;
}) {
  const t = useTranslations("studio.repurposePanel");
  const [selected, setSelected] = useState<RepurposeChannel[]>([...REPURPOSE_CHANNELS]);

  function toggle(channel: RepurposeChannel) {
    setSelected((current) =>
      current.includes(channel)
        ? current.filter((entry) => entry !== channel)
        : [...current, channel],
    );
  }

  return (
    <Panel
      aria-label={t("ariaLabel")}
      title={t("title")}
      action={
        <Button
          variant="secondary"
          size="sm"
          disabled={!canGenerate || isLoading || selected.length === 0}
          onClick={() => onGenerate(selected)}
        >
          {isLoading ? t("working") : result ? t("regenerate") : t("generate")}
        </Button>
      }
    >
      <fieldset
        disabled={!canGenerate || isLoading}
        className="flex flex-wrap gap-1.5 disabled:opacity-50"
      >
        <legend className="sr-only">{t("channelsToGenerate")}</legend>
        {REPURPOSE_CHANNELS.map((channel) => {
          const active = selected.includes(channel);
          const key = CHANNEL_KEY[channel];
          return (
            <label
              key={channel}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                active
                  ? "border-accent-dim bg-accent-dim/20 text-accent"
                  : "border-ink-700 text-ink-400 hover:border-ink-600",
              )}
              title={t(`channel.${key}.hint`)}
            >
              <input
                type="checkbox"
                checked={active}
                onChange={() => toggle(channel)}
                className="sr-only"
              />
              {t(`channel.${key}.label`)}
            </label>
          );
        })}
      </fieldset>

      <div aria-live="polite" className="mt-3">
        {error ? <p className="text-sm text-danger">{error}</p> : null}

        {result ? (
          <div className="flex flex-col gap-3">
            {result.xThread?.length ? (
              <ResultBlock label={t("xThreadCount", { count: result.xThread.length })}>
                <ol className="flex flex-col gap-2">
                  {result.xThread.map((tweet, index) => (
                    <li key={index} className="flex items-start gap-2">
                      <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm text-ink-200">
                        {tweet}
                      </p>
                      <CopyButton text={tweet} />
                    </li>
                  ))}
                </ol>
              </ResultBlock>
            ) : null}

            {result.linkedin ? (
              <ResultBlock label={t("linkedin")}>
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm text-ink-200">
                    {result.linkedin}
                  </p>
                  <CopyButton text={result.linkedin} />
                </div>
              </ResultBlock>
            ) : null}

            {result.facebook ? (
              <ResultBlock label={t("facebook")}>
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm text-ink-200">
                    {result.facebook}
                  </p>
                  <CopyButton text={result.facebook} />
                </div>
              </ResultBlock>
            ) : null}

            {result.emailTeaser ? (
              <ResultBlock label={t("emailTeaser")}>
                <div className="flex flex-col gap-2">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.7rem] uppercase tracking-wider text-ink-600">
                        {t("subject")}
                      </p>
                      <p className="text-sm text-ink-200">{result.emailTeaser.subject}</p>
                    </div>
                    <CopyButton text={result.emailTeaser.subject} />
                  </div>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.7rem] uppercase tracking-wider text-ink-600">
                        {t("preheader")}
                      </p>
                      <p className="text-sm text-ink-200">{result.emailTeaser.preheader}</p>
                    </div>
                    <CopyButton text={result.emailTeaser.preheader} />
                  </div>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.7rem] uppercase tracking-wider text-ink-600">{t("body")}</p>
                      <p className="whitespace-pre-wrap text-sm text-ink-200">
                        {result.emailTeaser.body}
                      </p>
                    </div>
                    <CopyButton text={result.emailTeaser.body} />
                  </div>
                </div>
              </ResultBlock>
            ) : null}
          </div>
        ) : null}

        {!result && !error ? (
          <p className="text-sm text-ink-400">
            {canGenerate ? t("pickChannels") : t("availableOnceWritten")}
          </p>
        ) : null}
      </div>
    </Panel>
  );
}
