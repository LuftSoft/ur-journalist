"use client";

import { useId, useState } from "react";
import { useSession } from "@/components/auth/SessionProvider";
import { Button } from "@/components/ui/Button";
import { PUBLISH_PROVIDERS, type PublishProvider } from "@/lib/publish/types";
import { cn } from "@/lib/cn";

export type PublishTargetView = {
  id: string;
  provider: PublishProvider;
  name: string;
  siteUrl: string;
  username: string;
  lastVerifiedAt: number | null;
  lastVerifyError: string | null;
};

const PROVIDER_LABEL: Record<PublishProvider, string> = {
  wordpress: "WordPress",
  ghost: "Ghost",
};

// Both have real connectors (lib/publish/wordpress.ts, lib/publish/ghost.ts).
const AVAILABLE_PROVIDERS: PublishProvider[] = ["wordpress", "ghost"];

/**
 * Ghost's Admin API Key is self-contained (`id:secret`) — there's no
 * separate username the way WordPress's application password needs one.
 * Per-provider copy for the two fields that mean different things depending
 * on which CMS is selected.
 */
const SECRET_FIELD: Record<
  PublishProvider,
  { label: string; placeholder: string; hint: string; needsUsername: boolean }
> = {
  wordpress: {
    label: "Application password",
    placeholder: "xxxx xxxx xxxx xxxx xxxx xxxx",
    hint: "WordPress → Users → Profile → Application Passwords. Not your account password.",
    needsUsername: true,
  },
  ghost: {
    label: "Admin API Key",
    placeholder: "64-char-id:64-char-secret",
    hint: "Ghost Admin → Settings → Integrations → Add custom integration → Admin API Key.",
    needsUsername: false,
  },
};

const INPUT_CLASS =
  "w-full min-w-0 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2 text-sm " +
  "text-ink-200 placeholder:text-ink-400 transition-colors hover:border-ink-600 " +
  "focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-accent/40";

const SELECT_CLASS =
  "h-10 w-full min-w-0 rounded-lg border border-ink-700 bg-ink-850 px-3 text-sm " +
  "text-ink-200 transition-colors hover:border-ink-600 focus-visible:border-accent " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40";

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

function ConnectForm({
  onConnect,
  onCancel,
  connecting,
  error,
}: {
  onConnect: (input: {
    provider: PublishProvider;
    name: string;
    siteUrl: string;
    username: string;
    secret: string;
  }) => void;
  onCancel: () => void;
  connecting: boolean;
  error: string | null;
}) {
  const ids = useId();
  const [provider, setProvider] = useState<PublishProvider>("wordpress");
  const [name, setName] = useState("");
  const [siteUrl, setSiteUrl] = useState("");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");

  const secretField = SECRET_FIELD[provider];
  const canSubmit =
    siteUrl.trim().length > 0 &&
    secret.trim().length > 0 &&
    (!secretField.needsUsername || username.trim().length > 0);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <label htmlFor={`${ids}-provider`} className={LABEL_CLASS}>
          CMS
        </label>
        <select
          id={`${ids}-provider`}
          className={SELECT_CLASS}
          value={provider}
          onChange={(event) => setProvider(event.target.value as PublishProvider)}
        >
          {PUBLISH_PROVIDERS.map((value) => (
            <option
              key={value}
              value={value}
              disabled={!AVAILABLE_PROVIDERS.includes(value)}
            >
              {PROVIDER_LABEL[value]}
              {AVAILABLE_PROVIDERS.includes(value) ? "" : " — coming soon"}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor={`${ids}-name`} className={LABEL_CLASS}>
          Label <span className="normal-case text-ink-600">— optional</span>
        </label>
        <input
          id={`${ids}-name`}
          type="text"
          maxLength={80}
          className={INPUT_CLASS}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Client's blog"
        />
      </div>

      <div>
        <label htmlFor={`${ids}-site-url`} className={LABEL_CLASS}>
          Site URL
        </label>
        <input
          id={`${ids}-site-url`}
          type="text"
          inputMode="url"
          maxLength={300}
          className={INPUT_CLASS}
          value={siteUrl}
          onChange={(event) => setSiteUrl(event.target.value)}
          placeholder="https://example.com"
        />
      </div>

      {secretField.needsUsername ? (
        <div>
          <label htmlFor={`${ids}-username`} className={LABEL_CLASS}>
            Username
          </label>
          <input
            id={`${ids}-username`}
            type="text"
            maxLength={160}
            autoComplete="off"
            className={INPUT_CLASS}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </div>
      ) : null}

      <div>
        <label htmlFor={`${ids}-secret`} className={LABEL_CLASS}>
          {secretField.label}
        </label>
        <input
          id={`${ids}-secret`}
          type="password"
          maxLength={500}
          autoComplete="off"
          className={INPUT_CLASS}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          placeholder={secretField.placeholder}
        />
        <p className="mt-1.5 text-xs text-ink-600">{secretField.hint}</p>
      </div>

      {error ? <p className="text-sm text-danger">{error}</p> : null}

      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={!canSubmit || connecting}
          onClick={() =>
            onConnect({
              provider,
              name: name.trim(),
              siteUrl: siteUrl.trim(),
              username: username.trim(),
              secret,
            })
          }
        >
          {connecting ? "Testing connection…" : "Test & connect"}
        </Button>
        <Button variant="secondary" size="sm" disabled={connecting} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function TargetRow({
  target,
  onDisconnect,
  onReverify,
  disconnecting,
  reverifying,
}: {
  target: PublishTargetView;
  onDisconnect: (id: string) => void;
  onReverify: (id: string) => void;
  disconnecting: boolean;
  reverifying: boolean;
}) {
  const status = target.lastVerifyError
    ? { label: "Connection failed", tone: "text-danger" }
    : target.lastVerifiedAt
      ? { label: `Verified ${timeAgo(target.lastVerifiedAt)}`, tone: "text-ink-500" }
      : { label: "Not verified yet", tone: "text-ink-500" };

  return (
    <li className="group rounded-lg border border-transparent px-2.5 py-2 transition-colors hover:border-ink-700 hover:bg-ink-850">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-ink-200">{target.name}</p>
          <p className="truncate text-xs text-ink-500">
            {PROVIDER_LABEL[target.provider]} · {target.siteUrl}
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          disabled={reverifying}
          className="shrink-0 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
          onClick={() => onReverify(target.id)}
        >
          {reverifying ? "Checking…" : "Re-verify"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={disconnecting}
          className="shrink-0 opacity-0 transition-opacity hover:not-disabled:text-danger focus-visible:opacity-100 group-hover:opacity-100"
          onClick={() => onDisconnect(target.id)}
        >
          ✕
        </Button>
      </div>
      <p className={cn("mt-1 text-xs", status.tone)}>
        {target.lastVerifyError ?? status.label}
      </p>
    </li>
  );
}

export function PublishPanel({
  targets,
  onConnect,
  onDisconnect,
  onReverify,
}: {
  targets: PublishTargetView[];
  onConnect: (input: {
    provider: PublishProvider;
    name: string;
    siteUrl: string;
    username: string;
    secret: string;
  }) => Promise<void>;
  onDisconnect: (id: string) => Promise<void>;
  onReverify: (id: string) => Promise<void>;
}) {
  const { enabled: authAvailable, user } = useSession();
  const signedIn = Boolean(user);

  const [connecting, setConnecting] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const [reverifyingId, setReverifyingId] = useState<string | null>(null);

  async function handleConnect(input: Parameters<typeof onConnect>[0]) {
    setConnecting(true);
    setConnectError(null);
    try {
      await onConnect(input);
      setConnectOpen(false);
    } catch (caught) {
      setConnectError(describeError(caught, "Could not connect to the site."));
    } finally {
      setConnecting(false);
    }
  }

  async function handleDisconnect(id: string) {
    setDisconnectingId(id);
    try {
      await onDisconnect(id);
    } catch {
      // The list simply won't shrink — nothing useful to add beyond that.
    } finally {
      setDisconnectingId(null);
    }
  }

  async function handleReverify(id: string) {
    setReverifyingId(id);
    try {
      await onReverify(id);
    } catch {
      // Row's own lastVerifyError (once refreshed by the caller) is the
      // feedback; nothing extra to show here.
    } finally {
      setReverifyingId(null);
    }
  }

  return (
    <section
      aria-label="Publish to CMS"
      className="rounded-2xl border border-ink-800 bg-ink-900/60 p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-accent">
          Connected sites
        </h2>
        {!connectOpen && signedIn ? (
          <Button variant="secondary" size="sm" onClick={() => setConnectOpen(true)}>
            + Connect
          </Button>
        ) : null}
      </div>

      {!authAvailable ? (
        <p className="mt-2 text-sm text-ink-400">Not available on this deployment.</p>
      ) : !signedIn ? (
        <p className="mt-2 text-sm text-ink-400">
          Sign in to connect a WordPress or Ghost site and publish drafts
          straight to it.
        </p>
      ) : connectOpen ? (
        <div className="mt-3">
          <ConnectForm
            onConnect={handleConnect}
            onCancel={() => {
              setConnectOpen(false);
              setConnectError(null);
            }}
            connecting={connecting}
            error={connectError}
          />
        </div>
      ) : (
        <div className="mt-3">
          <ul className="flex flex-col gap-0.5">
            {targets.map((target) => (
              <TargetRow
                key={target.id}
                target={target}
                onDisconnect={handleDisconnect}
                onReverify={handleReverify}
                disconnecting={disconnectingId === target.id}
                reverifying={reverifyingId === target.id}
              />
            ))}
          </ul>
          {targets.length === 0 ? (
            <p className="text-sm text-ink-400">
              No connected sites yet. &ldquo;+ Connect&rdquo; adds one.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
