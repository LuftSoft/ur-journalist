"use client";

import { memo } from "react";
import { useSession } from "@/components/auth/SessionProvider";
import { Button } from "@/components/ui/Button";
import type { Draft } from "@/lib/store";
import { cn } from "@/lib/cn";

const DAY_MS = 24 * 60 * 60 * 1000;

function relativeTime(timestamp: number): string {
  const elapsed = Date.now() - timestamp;
  if (elapsed < 60_000) return "just now";
  if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)}m ago`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / 3_600_000)}h ago`;
  return `${Math.floor(elapsed / DAY_MS)}d ago`;
}

function draftLabel(draft: Draft): string {
  return draft.outline?.title?.trim() || draft.brief.topic.trim() || "Untitled";
}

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
          {draftLabel(draft)}
        </span>
        <span className="block text-[0.7rem] text-ink-600">
          {relativeTime(draft.updatedAt)}
        </span>
      </button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Delete draft: ${draftLabel(draft)}`}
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
  // Don't dangle "sign in to keep them" at someone running the app with no
  // Supabase project configured — there is no sign-in for them to reach.
  const { enabled: authAvailable } = useSession();

  return (
    <section
      aria-label="Saved drafts"
      className="rounded-2xl border border-ink-800 bg-ink-900/60 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-accent">
          Drafts
        </h2>
        <Button variant="secondary" size="sm" onClick={onNew}>
          New
        </Button>
      </div>

      <p className="mt-1 text-[0.7rem] text-ink-600">
        {isRemote
          ? "Saved to your account."
          : authAvailable
            ? "Saved in this browser only. Sign in to keep them."
            : "Saved in this browser only."}
      </p>

      {drafts.length === 0 ? (
        <p className="mt-3 text-sm text-ink-400">
          Nothing saved yet. Drafts appear here as you write.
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
    </section>
  );
}
