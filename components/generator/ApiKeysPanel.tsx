"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useSession } from "@/components/auth/SessionProvider";
import { Button } from "@/components/ui/Button";
import { useRelativeTime } from "@/lib/hooks/useRelativeTime";
import type { ApiKey } from "@/lib/api-keys/store";
import { cn } from "@/lib/cn";
import { INPUT_CLASS, LABEL_CLASS } from "@/lib/ui";
import { CollapsiblePanel } from "@/components/ui/Panel";

function describeError(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

function CreateForm({
  onCreate,
  onCancel,
  creating,
  error,
}: {
  onCreate: (name: string) => void;
  onCancel: () => void;
  creating: boolean;
  error: string | null;
}) {
  const t = useTranslations("studio.apiKeysPanel");
  const tCommon = useTranslations("common");
  const ids = useId();
  const [name, setName] = useState("");

  return (
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor={`${ids}-name`} className={LABEL_CLASS}>
          {t("labelLabel")} <span className="normal-case text-ink-600">— {t("labelHint")}</span>
        </label>
        <input
          id={`${ids}-name`}
          type="text"
          maxLength={80}
          className={INPUT_CLASS}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("namePlaceholder")}
        />
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <Button size="sm" disabled={creating} onClick={() => onCreate(name.trim())}>
          {creating ? t("creating") : t("createKey")}
        </Button>
        <Button variant="secondary" size="sm" disabled={creating} onClick={onCancel}>
          {tCommon("cancel")}
        </Button>
      </div>
    </div>
  );
}

function RevealSecret({ secret, onDone }: { secret: string; onDone: () => void }) {
  const t = useTranslations("studio.apiKeysPanel");
  const tCommon = useTranslations("common");
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard denied — the key is still selectable text, so this needs no error UI of its own.
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-accent-dim bg-ink-850 p-3">
      <p className="text-sm text-ink-200">
        {t("copyNowWarning")}
      </p>
      <code className="break-all rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-xs text-accent-soft">
        {secret}
      </code>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={copy}>
          {copied ? tCommon("copied") : tCommon("copy")}
        </Button>
        <Button size="sm" onClick={onDone}>
          {t("done")}
        </Button>
      </div>
    </div>
  );
}

function KeyRow({
  apiKey,
  onRevoke,
  revoking,
}: {
  apiKey: ApiKey;
  onRevoke: (id: string) => void;
  revoking: boolean;
}) {
  const t = useTranslations("studio.apiKeysPanel");
  const relativeTime = useRelativeTime();
  const revoked = apiKey.revokedAt !== null;
  return (
    <li className="group rounded-lg border border-transparent px-2.5 py-2 transition-colors hover:border-ink-700 hover:bg-ink-850">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-sm", revoked ? "text-ink-500 line-through" : "text-ink-200")}>
            {apiKey.name}
          </p>
          <p className="truncate font-mono text-xs text-ink-500">{apiKey.prefix}…</p>
        </div>
        {!revoked ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={revoking}
            className="shrink-0 opacity-0 transition-opacity hover:not-disabled:text-danger focus-visible:opacity-100 group-hover:opacity-100"
            onClick={() => onRevoke(apiKey.id)}
          >
            {revoking ? t("revoking") : t("revoke")}
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-ink-600">
        {revoked
          ? t("revoked", { time: relativeTime(apiKey.revokedAt!) })
          : apiKey.lastUsedAt
            ? t("lastUsed", { time: relativeTime(apiKey.lastUsedAt) })
            : t("neverUsed")}
      </p>
    </li>
  );
}

export function ApiKeysPanel({
  keys,
  onCreate,
  onRevoke,
}: {
  keys: ApiKey[];
  onCreate: (name: string) => Promise<{ secret: string }>;
  onRevoke: (id: string) => Promise<void>;
}) {
  const t = useTranslations("studio.apiKeysPanel");
  const tCommon = useTranslations("common");
  const { enabled: authAvailable, user } = useSession();
  const signedIn = Boolean(user);

  const [creating, setCreating] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  async function handleCreate(name: string) {
    setCreating(true);
    setCreateError(null);
    try {
      const { secret } = await onCreate(name);
      setCreateOpen(false);
      setRevealedSecret(secret);
    } catch (caught) {
      setCreateError(describeError(caught, t("couldNotCreate")));
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id: string) {
    setRevokingId(id);
    try {
      await onRevoke(id);
    } catch {
      // The row's own state simply won't update — nothing useful to add here.
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <CollapsiblePanel
      aria-label={t("ariaLabel")}
      title={t("title")}
      summary={
        !authAvailable
          ? tCommon("unavailableHere")
          : !signedIn
            ? tCommon("signInToUse")
            : keys.length > 0
              ? t("activeCount", { count: keys.length })
              : t("summaryDefault")
      }
      action={
        !createOpen && !revealedSecret && signedIn ? (
          <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>
            {t("newButton")}
          </Button>
        ) : null
      }
    >

      {!authAvailable ? (
        <p className="mt-2 text-sm text-ink-400">{t("notAvailable")}</p>
      ) : !signedIn ? (
        <p className="mt-2 text-sm text-ink-400">
          {t("signInPrompt")}
        </p>
      ) : revealedSecret ? (
        <div className="mt-3">
          <RevealSecret secret={revealedSecret} onDone={() => setRevealedSecret(null)} />
        </div>
      ) : createOpen ? (
        <div className="mt-3">
          <CreateForm
            onCreate={handleCreate}
            onCancel={() => {
              setCreateOpen(false);
              setCreateError(null);
            }}
            creating={creating}
            error={createError}
          />
        </div>
      ) : (
        <div className="mt-3">
          <ul className="flex flex-col gap-0.5">
            {keys.map((apiKey) => (
              <KeyRow
                key={apiKey.id}
                apiKey={apiKey}
                onRevoke={handleRevoke}
                revoking={revokingId === apiKey.id}
              />
            ))}
          </ul>
          {keys.length === 0 ? (
            <p className="text-sm text-ink-400">
              {t("noKeysYet")}
            </p>
          ) : null}
        </div>
      )}
    </CollapsiblePanel>
  );
}
