"use client";

import { useId, useState } from "react";
import { useSession } from "@/components/auth/SessionProvider";
import { Button } from "@/components/ui/Button";
import type { ApiKey } from "@/lib/api-keys/store";
import { cn } from "@/lib/cn";

const INPUT_CLASS =
  "w-full min-w-0 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm " +
  "text-ink-200 placeholder:text-ink-400 transition-colors hover:border-ink-600 " +
  "focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-accent/40";

const LABEL_CLASS =
  "mb-1.5 block text-xs font-medium uppercase tracking-wider text-ink-400";

function describeError(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

function timeAgo(ms: number): string {
  const diff = Date.now() - ms;
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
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
  const ids = useId();
  const [name, setName] = useState("");

  return (
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor={`${ids}-name`} className={LABEL_CLASS}>
          Label <span className="normal-case text-ink-600">— what will use this key</span>
        </label>
        <input
          id={`${ids}-name`}
          type="text"
          maxLength={80}
          className={INPUT_CLASS}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="n8n workflow, my script…"
        />
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <Button size="sm" disabled={creating} onClick={() => onCreate(name.trim())}>
          {creating ? "Creating…" : "Create key"}
        </Button>
        <Button variant="secondary" size="sm" disabled={creating} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function RevealSecret({ secret, onDone }: { secret: string; onDone: () => void }) {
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
        Copy this now — it won&apos;t be shown again. Losing it means revoking
        this key and creating a new one.
      </p>
      <code className="break-all rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-xs text-accent-soft">
        {secret}
      </code>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button size="sm" onClick={onDone}>
          Done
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
            {revoking ? "Revoking…" : "Revoke"}
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-ink-600">
        {revoked
          ? `Revoked ${timeAgo(apiKey.revokedAt!)}`
          : apiKey.lastUsedAt
            ? `Last used ${timeAgo(apiKey.lastUsedAt)}`
            : "Never used"}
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
      setCreateError(describeError(caught, "Could not create the key."));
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
    <section
      aria-label="API keys"
      className="rounded-2xl border border-ink-800 bg-ink-900/60 p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-accent">
          API keys
        </h2>
        {!createOpen && !revealedSecret && signedIn ? (
          <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>
            + New
          </Button>
        ) : null}
      </div>

      {!authAvailable ? (
        <p className="mt-2 text-sm text-ink-400">Not available on this deployment.</p>
      ) : !signedIn ? (
        <p className="mt-2 text-sm text-ink-400">
          Sign in to create an API key for scripts and integrations.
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
              No API keys yet. &ldquo;+ New&rdquo; creates one.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
