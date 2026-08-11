"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
  LANGUAGES,
  LENGTHS,
  TONES,
  WORD_TARGETS,
  type Brief,
} from "@/lib/ai/schemas";
import { cn } from "@/lib/cn";

const TONE_LABEL: Record<(typeof TONES)[number], string> = {
  professional: "Professional",
  conversational: "Conversational",
  technical: "Technical",
  persuasive: "Persuasive",
  storytelling: "Storytelling",
};

const LENGTH_LABEL: Record<(typeof LENGTHS)[number], string> = {
  short: "Short",
  medium: "Medium",
  long: "Long",
};

const LANGUAGE_LABEL: Record<(typeof LANGUAGES)[number], string> = {
  en: "English",
  vi: "Tiếng Việt",
};

const SELECT_CLASS =
  "h-10 w-full min-w-0 rounded-lg border border-ink-700 bg-ink-850 px-3 text-sm " +
  "text-ink-200 transition-colors hover:border-ink-600 focus-visible:border-accent " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40";

const INPUT_CLASS =
  "w-full min-w-0 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2.5 text-sm " +
  "text-ink-200 placeholder:text-ink-400 transition-colors hover:border-ink-600 " +
  "focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-accent/40";

const LABEL_CLASS =
  "mb-1.5 block text-xs font-medium uppercase tracking-wider text-ink-400";

function parseKeywords(raw: string): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim().slice(0, 40);
    if (trimmed) seen.add(trimmed);
    if (seen.size >= 10) break;
  }
  return [...seen];
}

export function TopicForm({
  brief,
  onChange,
  onSubmit,
  isLoading,
  disabled,
}: {
  brief: Brief;
  onChange: (brief: Brief) => void;
  onSubmit: () => void;
  isLoading: boolean;
  disabled: boolean;
}) {
  const ids = useId();
  const topicRef = useRef<HTMLTextAreaElement>(null);
  const [topicError, setTopicError] = useState<string | null>(null);
  const [keywordText, setKeywordText] = useState(brief.keywords.join(", "));

  const topicId = `${ids}-topic`;
  const topicErrorId = `${ids}-topic-error`;

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (brief.topic.trim().length < 3) {
      setTopicError("Give the topic at least a few words.");
      topicRef.current?.focus();
      return;
    }
    setTopicError(null);
    onSubmit();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div>
        <label htmlFor={topicId} className={LABEL_CLASS}>
          What should the article be about?
        </label>
        <textarea
          id={topicId}
          ref={topicRef}
          name="topic"
          rows={3}
          maxLength={200}
          autoComplete="off"
          value={brief.topic}
          aria-invalid={topicError ? true : undefined}
          aria-describedby={topicError ? topicErrorId : undefined}
          onChange={(event) => {
            if (topicError) setTopicError(null);
            onChange({ ...brief, topic: event.target.value });
          }}
          placeholder="Why most engineering teams pick the wrong database…"
          className={cn(
            INPUT_CLASS,
            "resize-none leading-relaxed",
            topicError && "border-danger focus-visible:border-danger",
          )}
        />
        <div className="mt-1.5 flex items-start justify-between gap-3">
          <p
            id={topicErrorId}
            className={cn(
              "text-xs text-danger",
              topicError ? "visible" : "invisible",
            )}
          >
            {topicError ?? "placeholder"}
          </p>
          <span className="shrink-0 font-mono text-[0.7rem] text-ink-400">
            {brief.topic.length}/200
          </span>
        </div>
      </div>

      {/* Two columns, not three: this form lives in a ~26rem rail, and `sm:`
          keys off the viewport, so a third column truncates every label. */}
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <label htmlFor={`${ids}-lang`} className={LABEL_CLASS}>
            Language
          </label>
          <select
            id={`${ids}-lang`}
            name="language"
            className={SELECT_CLASS}
            value={brief.language}
            onChange={(event) =>
              onChange({
                ...brief,
                language: event.target.value as Brief["language"],
              })
            }
          >
            {LANGUAGES.map((value) => (
              <option key={value} value={value}>
                {LANGUAGE_LABEL[value]}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label htmlFor={`${ids}-tone`} className={LABEL_CLASS}>
            Tone
          </label>
          <select
            id={`${ids}-tone`}
            name="tone"
            className={SELECT_CLASS}
            value={brief.tone}
            onChange={(event) =>
              onChange({ ...brief, tone: event.target.value as Brief["tone"] })
            }
          >
            {TONES.map((value) => (
              <option key={value} value={value}>
                {TONE_LABEL[value]}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label htmlFor={`${ids}-length`} className={LABEL_CLASS}>
            Length
          </label>
          <select
            id={`${ids}-length`}
            name="length"
            className={SELECT_CLASS}
            value={brief.length}
            onChange={(event) =>
              onChange({
                ...brief,
                length: event.target.value as Brief["length"],
              })
            }
          >
            {LENGTHS.map((value) => (
              <option key={value} value={value}>
                {LENGTH_LABEL[value]}
              </option>
            ))}
          </select>
          {/* Word target lives outside the option text: at this column width the
              select truncates it to something meaningless like "Medium · 9". */}
          <p className="mt-1 font-mono text-[0.7rem] text-ink-600">
            {WORD_TARGETS[brief.length]} words
          </p>
        </div>
      </div>

      <div>
        <label htmlFor={`${ids}-audience`} className={LABEL_CLASS}>
          Reader <span className="normal-case text-ink-600">— optional</span>
        </label>
        <input
          id={`${ids}-audience`}
          name="audience"
          type="text"
          maxLength={120}
          autoComplete="off"
          className={INPUT_CLASS}
          value={brief.audience}
          onChange={(event) =>
            onChange({ ...brief, audience: event.target.value })
          }
          placeholder="Backend engineers at early-stage startups…"
        />
      </div>

      <div>
        <label htmlFor={`${ids}-keywords`} className={LABEL_CLASS}>
          Keywords{" "}
          <span className="normal-case text-ink-600">
            — optional, comma separated
          </span>
        </label>
        <input
          id={`${ids}-keywords`}
          name="keywords"
          type="text"
          autoComplete="off"
          spellCheck={false}
          className={INPUT_CLASS}
          value={keywordText}
          onChange={(event) => {
            setKeywordText(event.target.value);
            onChange({ ...brief, keywords: parseKeywords(event.target.value) });
          }}
          placeholder="postgres, sharding, read replicas…"
        />
        {brief.keywords.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {brief.keywords.map((keyword) => (
              <li
                key={keyword}
                className="rounded-full border border-ink-700 bg-ink-850 px-2.5 py-0.5 text-xs text-ink-300"
              >
                {keyword}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <Button
        type="submit"
        size="lg"
        disabled={isLoading || disabled}
        className="w-full"
      >
        {isLoading ? "Planning the article…" : "Plan the article"}
      </Button>
    </form>
  );
}
