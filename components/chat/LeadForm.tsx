"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/**
 * Offered once the visitor shows buying intent — never as a gate in front of
 * the conversation. Making someone hand over an email before they get an answer
 * is the fastest way to lose them.
 */
export function LeadForm({
  context,
  onDone,
}: {
  context: string;
  onDone: () => void;
}) {
  const ids = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setError("That doesn't look like an email address.");
      inputRef.current?.focus();
      return;
    }

    setStatus("sending");
    setError(null);

    try {
      const response = await fetch("/api/lead", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: trimmed, context }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(payload?.error ?? "Could not send that.");
      }
      setStatus("sent");
      onDone();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not send that.");
      setStatus("idle");
    }
  }

  if (status === "sent") {
    return (
      <p className="rounded-lg border border-accent-dim/60 bg-ink-850 px-3 py-2 text-xs text-ink-300">
        Thanks — you&rsquo;ll get a reply from a human, not from me.
      </p>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-lg border border-accent-dim/60 bg-ink-850 p-3"
    >
      <label htmlFor={`${ids}-email`} className="block text-xs text-ink-300">
        Want a real answer on this? Leave an email.
      </label>
      <div className="mt-2 flex min-w-0 gap-2">
        <input
          id={`${ids}-email`}
          ref={inputRef}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          spellCheck={false}
          value={email}
          onChange={(event) => {
            if (error) setError(null);
            setEmail(event.target.value);
          }}
          placeholder="you@company.com…"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${ids}-error` : undefined}
          className={cn(
            "h-8 w-full min-w-0 rounded-md border border-ink-700 bg-ink-900 px-2 text-xs text-ink-200 placeholder:text-ink-600 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
            error && "border-danger",
          )}
        />
        <Button type="submit" size="sm" disabled={status === "sending"}>
          {status === "sending" ? "…" : "Send"}
        </Button>
      </div>
      {error ? (
        <p id={`${ids}-error`} className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
