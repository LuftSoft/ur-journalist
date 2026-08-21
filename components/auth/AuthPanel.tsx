"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { useSession } from "./SessionProvider";

/**
 * Sign-in starts from `/app`, so the callback has to be told to come back here.
 * Without the `next` param it falls through to its `/` default and drops the
 * user on the marketing landing after a successful sign-in.
 */
function callbackUrl(): string {
  const next = window.location.pathname + window.location.search;
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
}

const INPUT_CLASS =
  "h-9 w-full min-w-0 rounded-lg border border-ink-700 bg-ink-850 px-3 text-sm " +
  "text-ink-200 placeholder:text-ink-400 transition-colors hover:border-ink-600 " +
  "focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-accent/40";

export function AuthPanel() {
  const t = useTranslations("auth");
  const { supabase, user, ready, enabled } = useSession();
  const ids = useId();
  const emailRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  // No Supabase project configured — the demo runs fully anonymous, so showing
  // a broken sign-in would be worse than showing none.
  if (!enabled) return null;

  if (!ready) {
    return <div className="h-9 w-28 rounded-lg bg-ink-850" aria-hidden="true" />;
  }

  if (user) {
    return (
      <div className="flex min-w-0 items-center gap-3">
        <span className="min-w-0 truncate text-sm text-ink-400">
          {user.email}
        </span>
        <Link
          href="/app/usage"
          className="text-sm text-ink-400 underline decoration-ink-700 underline-offset-2 transition-colors hover:text-accent hover:decoration-accent"
        >
          {t("usage")}
        </Link>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void supabase?.auth.signOut()}
        >
          {t("signOut")}
        </Button>
      </div>
    );
  }

  async function sendMagicLink(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) return;

    const trimmed = email.trim();
    if (!trimmed) {
      setError(t("enterEmail"));
      emailRef.current?.focus();
      return;
    }

    setStatus("sending");
    setError(null);

    const { error: sendError } = await supabase.auth.signInWithOtp({
      email: trimmed,
      options: { emailRedirectTo: callbackUrl() },
    });

    if (sendError) {
      setError(sendError.message);
      setStatus("idle");
      emailRef.current?.focus();
      return;
    }
    setStatus("sent");
  }

  function signInWithGoogle() {
    void supabase?.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl() },
    });
  }

  if (!open) {
    return (
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {t("signInToSaveDrafts")}
      </Button>
    );
  }

  return (
    <div className="w-full max-w-sm rounded-xl border border-ink-800 bg-ink-900 p-3">
      <div aria-live="polite">
        {status === "sent" ? (
          <p className="text-sm text-ink-300">
            {t.rich("checkEmailForLink", {
              value: email,
              em: (chunks) => <span className="text-ink-200">{chunks}</span>,
            })}
          </p>
        ) : null}
      </div>

      {status === "sent" ? null : (
        <>
          <form onSubmit={sendMagicLink} className="flex flex-col gap-2">
            <label htmlFor={`${ids}-email`} className="sr-only">
              {t("emailAddress")}
            </label>
            <div className="flex min-w-0 gap-2">
              <input
                id={`${ids}-email`}
                ref={emailRef}
                type="email"
                name="email"
                autoComplete="email"
                inputMode="email"
                spellCheck={false}
                required
                value={email}
                onChange={(event) => {
                  if (error) setError(null);
                  setEmail(event.target.value);
                }}
                placeholder={t("emailPlaceholder")}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${ids}-error` : undefined}
                className={cn(INPUT_CLASS, error && "border-danger")}
              />
              <Button type="submit" size="sm" disabled={status === "sending"}>
                {status === "sending" ? t("sending") : t("sendLink")}
              </Button>
            </div>
            {error ? (
              <p id={`${ids}-error`} className="text-xs text-danger">
                {error}
              </p>
            ) : null}
          </form>

          <div className="mt-2 flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="flex-1"
              onClick={signInWithGoogle}
            >
              {t("continueWithGoogle")}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
