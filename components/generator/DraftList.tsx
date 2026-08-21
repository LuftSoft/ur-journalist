"use client";

import { useTranslations } from "next-intl";
import { memo } from "react";
import { useSession } from "@/components/auth/SessionProvider";
import { Button } from "@/components/ui/Button";
import { useRelativeTime } from "@/lib/hooks/useRelativeTime";
import type { Draft } from "@/lib/store";
import { cn } from "@/lib/cn";
import { Panel } from "@/components/ui/Panel";

const DraftRow = memo(function DraftRow({
  draft,
  isActive,
  onOpen,
  onDelete,
}: {
  draft: Draft;
  isActive: boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const t = useTranslations("studio.draftList");
  const relativeTime = useRelativeTime();
  const label = draft.outline?.title?.trim() || draft.brief.topic.trim() || t("untitled");

  return (
    <li
      className={cn(
        "group flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors",
        isActive
          ? "border-accent-dim bg-ink-850"
          : "border-transparent hover:border-ink-700 hover:bg-ink-850",
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(draft.id)}
        className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950 rounded"
      >
        <span className="block truncate text-sm text-ink-200">
          {label}
        </span>
        <span className="block text-[0.7rem] text-ink-600">
          {relativeTime(draft.updatedAt)}
        </span>
      </button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={t("deleteDraft", { name: label })}
        className="shrink-0 opacity-0 transition-opacity hover:not-disabled:text-danger focus-visible:opacity-100 group-hover:opacity-100"
        onClick={() => onDelete(draft.id)}
      >
        ✕
      </Button>
    </li>
  );
});

export function DraftList({
  drafts,
  activeId,
  isRemote,
  onOpen,
  onDelete,
  onNew,
}: {
  drafts: Draft[];
  activeId: string | null;
  isRemote: boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onNew: () => void;
}) {
  const t = useTranslations("studio.draftList");
  // Don't dangle "sign in to keep them" at someone running the app with no
  // Supabase project configured — there is no sign-in for them to reach.
  const { enabled: authAvailable } = useSession();

  return (
    <Panel
      aria-label={t("ariaLabel")}
      title={t("title")}
      action={
        <Button variant="secondary" size="sm" onClick={onNew}>
          {t("new")}
        </Button>
      }
    >
      <p className="-mt-2 text-[0.7rem] text-ink-600">
        {isRemote
          ? t("savedToAccount")
          : authAvailable
            ? t("savedLocallySignIn")
            : t("savedLocally")}
      </p>

      {drafts.length === 0 ? (
        <p className="mt-3 text-sm text-ink-400">
          {t("nothingSavedYet")}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-0.5">
          {drafts.map((draft) => (
            <DraftRow
              key={draft.id}
              draft={draft}
              isActive={draft.id === activeId}
              onOpen={onOpen}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}
