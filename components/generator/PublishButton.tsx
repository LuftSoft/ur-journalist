"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { PublishTargetView } from "@/components/generator/PublishPanel";
import { Button } from "@/components/ui/Button";
import { useRelativeTime } from "@/lib/hooks/useRelativeTime";
import type { DocumentPublication } from "@/lib/store";
import type { PublishMode } from "@/lib/publish/types";

const SELECT_CLASS =
  "select-field-paper h-8 min-w-0 rounded-lg border border-paper-edge bg-white/60 pl-2 text-xs " +
  "text-paper-muted transition-colors hover:bg-white focus-visible:outline-none " +
  "focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-not-allowed disabled:opacity-50";

function describeError(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

/**
 * Lives in ArticleView's toolbar slot next to ExportBar. Sends the stored
 * `remoteId` for the selected target (if any) so the connector treats this
 * as an update rather than a new post — see documents.publications
 * (lib/store/index.ts) and the republish contract in
 * docs/growth-directions.md ("republish updates, never duplicates").
 */
export function PublishButton({
  targets,
  title,
  markdown,
  publications,
  onPublished,
  disabled,
}: {
  targets: PublishTargetView[];
  title: string;
  markdown: string;
  publications: Record<string, DocumentPublication>;
  onPublished: (
    targetId: string,
    result: { remoteId: string; url: string },
    mode: PublishMode,
  ) => void;
  disabled: boolean;
}) {
  const t = useTranslations("studio.publishButton");
  const relativeTime = useRelativeTime();
  const [targetId, setTargetId] = useState(targets[0]?.id ?? "");
  const [mode, setMode] = useState<PublishMode>("draft");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (targets.length === 0) return null;

  const existing = publications[targetId];

  async function handlePublish() {
    if (!targetId) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch(`/api/publish/targets/${targetId}/publish`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title,
          markdown,
          mode,
          remoteId: publications[targetId]?.remoteId,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error ?? t("publishFailed"));
      setResult({ url: payload.url });
      onPublished(targetId, { remoteId: payload.remoteId, url: payload.url }, mode);
    } catch (caught) {
      setError(describeError(caught, t("publishFailed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      <select
        className={SELECT_CLASS}
        value={targetId}
        disabled={disabled || busy}
        onChange={(event) => {
          setTargetId(event.target.value);
          setResult(null);
          setError(null);
        }}
        aria-label={t("publishTo")}
      >
        {targets.map((target) => (
          <option key={target.id} value={target.id}>
            {target.name}
          </option>
        ))}
      </select>
      <select
        className={SELECT_CLASS}
        value={mode}
        disabled={disabled || busy}
        onChange={(event) => setMode(event.target.value as PublishMode)}
        aria-label={t("publishAs")}
      >
        <option value="draft">{t("asDraft")}</option>
        <option value="publish">{t("publishLive")}</option>
      </select>
      <Button
        variant="paper"
        size="sm"
        disabled={disabled || busy || !targetId}
        onClick={handlePublish}
      >
        {busy ? t("publishing") : existing ? t("republish") : t("publish")}
      </Button>
      {!result && !error && existing ? (
        <span className="text-xs text-paper-muted">
          {t("lastPublished", { time: relativeTime(existing.publishedAt) })}
        </span>
      ) : null}
      {result ? (
        <a
          href={result.url}
          target="_blank"
          rel="noreferrer"
          className="text-xs text-accent underline underline-offset-2"
        >
          {t("viewPost")}
        </a>
      ) : null}
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </div>
  );
}
