"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useSession } from "@/components/auth/SessionProvider";
import { Button } from "@/components/ui/Button";
import { useRelativeTime } from "@/lib/hooks/useRelativeTime";
import { PUBLISH_PROVIDERS, type PublishProvider } from "@/lib/publish/types";
import { cn } from "@/lib/cn";
import { INPUT_CLASS, LABEL_CLASS, SELECT_CLASS } from "@/lib/ui";
import { CollapsiblePanel } from "@/components/ui/Panel";

export type PublishTargetView = {
  id: string;
  provider: PublishProvider;
  name: string;
  siteUrl: string;
  username: string;
  lastVerifiedAt: number | null;
  lastVerifyError: string | null;
};

// Both have real connectors (lib/publish/wordpress.ts, lib/publish/ghost.ts).
const AVAILABLE_PROVIDERS: PublishProvider[] = ["wordpress", "ghost"];

function describeError(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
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
  const t = useTranslations("studio.publishPanel");
  const tCommon = useTranslations("common");
  const ids = useId();
  const [provider, setProvider] = useState<PublishProvider>("wordpress");
  const [name, setName] = useState("");
  const [siteUrl, setSiteUrl] = useState("");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");

  /**
   * Ghost's Admin API Key is self-contained (`id:secret`) — there's no
   * separate username the way WordPress's application password needs one.
   * Per-provider copy for the two fields that mean different things
   * depending on which CMS is selected.
   */
  const secretField = {
    label: t(`secretField.${provider}.label`),
    placeholder: t(`secretField.${provider}.placeholder`),
    hint: t(`secretField.${provider}.hint`),
    needsUsername: provider === "wordpress",
  };
  const canSubmit =
    siteUrl.trim().length > 0 &&
    secret.trim().length > 0 &&
    (!secretField.needsUsername || username.trim().length > 0);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <label htmlFor={`${ids}-provider`} className={LABEL_CLASS}>
          {t("cms")}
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
              {t(`providerLabel.${value}`)}
              {AVAILABLE_PROVIDERS.includes(value) ? "" : t("comingSoon")}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor={`${ids}-name`} className={LABEL_CLASS}>
          {t("label")} <span className="normal-case text-ink-600">— {t("optional")}</span>
        </label>
        <input
          id={`${ids}-name`}
          type="text"
          maxLength={80}
          className={INPUT_CLASS}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("labelPlaceholder")}
        />
      </div>

      <div>
        <label htmlFor={`${ids}-site-url`} className={LABEL_CLASS}>
          {t("siteUrl")}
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
            {t("username")}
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
          {connecting ? t("testingConnection") : t("testAndConnect")}
        </Button>
        <Button variant="secondary" size="sm" disabled={connecting} onClick={onCancel}>
          {tCommon("cancel")}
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
  const t = useTranslations("studio.publishPanel");
  const relativeTime = useRelativeTime();

  const status = target.lastVerifyError
    ? { label: t("connectionFailed"), tone: "text-danger" }
    : target.lastVerifiedAt
      ? {
          label: t("verified", { time: relativeTime(target.lastVerifiedAt) }),
          tone: "text-ink-500",
        }
      : { label: t("notVerifiedYet"), tone: "text-ink-500" };

  return (
    <li className="group rounded-lg border border-transparent px-2.5 py-2 transition-colors hover:border-ink-700 hover:bg-ink-850">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-ink-200">{target.name}</p>
          <p className="truncate text-xs text-ink-500">
            {t(`providerLabel.${target.provider}`)} · {target.siteUrl}
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          disabled={reverifying}
          className="shrink-0 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
          onClick={() => onReverify(target.id)}
        >
          {reverifying ? t("checking") : t("reverify")}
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
  const t = useTranslations("studio.publishPanel");
  const tCommon = useTranslations("common");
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
      setConnectError(describeError(caught, t("couldNotConnect")));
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
    <CollapsiblePanel
      aria-label={t("ariaLabel")}
      title={t("title")}
      summary={
        !authAvailable
          ? tCommon("unavailableHere")
          : !signedIn
            ? tCommon("signInToUse")
            : targets.length > 0
              ? t("connectedCount", { count: targets.length })
              : t("summaryDefault")
      }
      action={
        !connectOpen && signedIn ? (
          <Button variant="secondary" size="sm" onClick={() => setConnectOpen(true)}>
            {t("connectButton")}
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
              {t("noConnectedSites")}
            </p>
          ) : null}
        </div>
      )}
    </CollapsiblePanel>
  );
}
