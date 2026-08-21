"use client";

import { useTranslations } from "next-intl";
import { memo, useEffect, useRef, useState } from "react";
import { LeadForm } from "@/components/chat/LeadForm";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { useTextStream } from "@/lib/use-text-stream";

type Message = { role: "user" | "assistant"; content: string };

const STORAGE_KEY = "aiwriter.chat.v1";
const MAX_STORED = 20;

const SUGGESTION_KEYS = ["suggestion1", "suggestion2", "suggestion3"] as const;

/**
 * Buying intent, detected with keywords rather than another model call.
 * A second round trip to classify one short message would cost more than the
 * answer itself, and the failure mode here is only a form shown a turn late.
 */
const INTENT = /\b(price|pricing|cost|quote|hire|freelance|contract|budget|rate|build (me|us|this)|custom)\b|giá|báo giá|thuê|chi phí|hợp đồng|ngân sách/i;

const Bubble = memo(function Bubble({
  message,
  streaming,
}: {
  message: Message;
  streaming?: boolean;
}) {
  const isUser = message.role === "user";
  return (
    <div className={cn("flex min-w-0", isUser ? "justify-end" : "justify-start")}>
      <p
        className={cn(
          "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-[0.82rem] leading-relaxed",
          isUser
            ? "bg-accent text-on-accent"
            : "border border-ink-800 bg-ink-850 text-ink-200",
          streaming && "streaming-caret",
        )}
      >
        {message.content}
      </p>
    </div>
  );
});

export function ChatWidget() {
  const t = useTranslations("chat.widget");
  const OPENING: Message = { role: "assistant", content: t("opening") };

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([OPENING]);
  const [input, setInput] = useState("");
  const [leadOffered, setLeadOffered] = useState(false);
  const [leadDone, setLeadDone] = useState(false);

  const stream = useTextStream();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length <= 1) return;
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: 1, messages: messages.slice(-MAX_STORED) }),
      );
    } catch {
      // Private mode: the conversation simply won't survive a reload.
    }
  }, [messages]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Keep the newest message in view as it streams.
  useEffect(() => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, stream.text]);

  const restoredRef = useRef(false);

  /**
   * The previous conversation is restored on first open, not on mount.
   *
   * Most visitors never open the widget, and reading + parsing sessionStorage
   * on every page load for them is work nobody asked for. Doing it in an event
   * handler also sidesteps the hydration hazard of reading browser-only storage
   * during render.
   */
  function openPanel() {
    if (!restoredRef.current) {
      restoredRef.current = true;
      try {
        const raw = sessionStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { version: 1; messages: Message[] };
          if (parsed?.version === 1 && Array.isArray(parsed.messages)) {
            setMessages(parsed.messages);
          }
        }
      } catch {
        // Corrupt or unavailable storage just means starting fresh.
      }
    }
    setOpen(true);
  }

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || stream.isStreaming) return;

    const next: Message[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    if (INTENT.test(content)) setLeadOffered(true);

    const reply = await stream.start({
      url: "/api/chat",
      // The opening greeting is always messages[0] and never appended again,
      // so index is a stable way to exclude it — object identity isn't:
      // OPENING is a fresh object every render (it's built from `t()`), so
      // comparing by reference would silently stop filtering it out.
      body: { messages: next.filter((_, i) => i !== 0) },
    });

    if (reply) setMessages([...next, { role: "assistant", content: reply }]);
    // Deliberately no reset() here: it would clear `error` in the same tick it
    // was set, so failures would never reach the screen. `start()` already
    // clears text and error at the beginning of the next send.
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={open ? t("closeChat") : t("askAQuestion")}
        aria-expanded={open}
        onClick={() => (open ? close() : openPanel())}
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-40 inline-flex h-12 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-on-accent shadow-lg transition-transform duration-150 hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950 active:scale-95"
      >
        <span aria-hidden="true">{open ? "✕" : "💬"}</span>
        <span>{open ? t("close") : t("ask")}</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={t("dialogLabel")}
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
          }}
          className="fixed bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+4rem))] right-[max(1rem,env(safe-area-inset-right))] z-40 flex max-h-[min(32rem,calc(100dvh-7rem))] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-ink-800 bg-ink-900 shadow-2xl"
        >
          <div className="border-b border-ink-800 px-4 py-3">
            <h2 className="text-sm font-medium text-ink-200">
              {t("heading")}
            </h2>
            <p className="mt-0.5 text-[0.7rem] text-ink-600">
              {t("subheading")}
            </p>
          </div>

          <div
            ref={logRef}
            aria-live="polite"
            className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-4 py-3"
          >
            {messages.map((message, index) => (
              <Bubble key={index} message={message} />
            ))}

            {stream.isStreaming ? (
              <Bubble
                message={{ role: "assistant", content: stream.text }}
                streaming
              />
            ) : null}

            {stream.error ? (
              <p
                role="alert"
                className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger"
              >
                {stream.error}
              </p>
            ) : null}

            {messages.length === 1 && !stream.isStreaming ? (
              <ul className="mt-1 flex flex-col gap-1.5">
                {SUGGESTION_KEYS.map((key) => {
                  const suggestion = t(key);
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        onClick={() => void send(suggestion)}
                        className="w-full rounded-lg border border-ink-800 px-3 py-1.5 text-left text-xs text-ink-300 transition-colors hover:border-ink-700 hover:text-ink-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        {suggestion}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {leadOffered && !leadDone ? (
              <LeadForm
                context={messages
                  .filter((m) => m.role === "user")
                  .slice(-3)
                  .map((m) => m.content)
                  .join(" | ")
                  .slice(0, 500)}
                onDone={() => setLeadDone(true)}
              />
            ) : null}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send(input);
            }}
            className="flex min-w-0 gap-2 border-t border-ink-800 p-3"
          >
            <label htmlFor="chat-input" className="sr-only">
              {t("yourQuestion")}
            </label>
            <input
              id="chat-input"
              ref={inputRef}
              type="text"
              autoComplete="off"
              maxLength={1000}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={t("inputPlaceholder")}
              className="h-9 w-full min-w-0 rounded-lg border border-ink-700 bg-ink-850 px-3 text-sm text-ink-200 placeholder:text-ink-600 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            />
            <Button
              type="submit"
              size="sm"
              disabled={stream.isStreaming || !input.trim()}
            >
              {t("send")}
            </Button>
          </form>
        </div>
      ) : null}
    </>
  );
}
