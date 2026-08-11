"use client";

import { memo, useId } from "react";
import { Button } from "@/components/ui/Button";
import type { Outline, OutlineSection } from "@/lib/ai/schemas";
import { cn } from "@/lib/cn";

const FIELD =
  "w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 py-1 " +
  "text-ink-200 transition-colors hover:border-ink-700 focus-visible:border-accent " +
  "focus-visible:bg-ink-850 focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-accent/30 disabled:hover:border-transparent";

/**
 * Defined at module scope, not inside OutlineEditor — an inline component
 * remounts every row on each keystroke, which loses focus mid-edit.
 */
const SectionRow = memo(function SectionRow({
  section,
  index,
  total,
  editable,
  onChange,
  onMove,
  onRemove,
}: {
  section: OutlineSection;
  index: number;
  total: number;
  editable: boolean;
  onChange: (index: number, next: OutlineSection) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
}) {
  const ids = useId();
  const headingId = `${ids}-heading`;
  const pointsId = `${ids}-points`;

  return (
    <li className="group relative rounded-xl border border-ink-800 bg-ink-900/60 p-3 pl-10 transition-colors hover:border-ink-700">
      <span
        aria-hidden="true"
        className="absolute left-3 top-3.5 font-mono text-xs text-ink-600"
      >
        {String(index + 1).padStart(2, "0")}
      </span>

      <label htmlFor={headingId} className="sr-only">
        Section {index + 1} heading
      </label>
      <input
        id={headingId}
        type="text"
        value={section.heading}
        disabled={!editable}
        autoComplete="off"
        className={cn(FIELD, "text-[0.95rem] font-medium")}
        onChange={(event) =>
          onChange(index, { ...section, heading: event.target.value })
        }
      />

      <label htmlFor={pointsId} className="sr-only">
        Section {index + 1} key points, one per line
      </label>
      <textarea
        id={pointsId}
        rows={Math.max(2, section.keyPoints.length)}
        value={section.keyPoints.join("\n")}
        disabled={!editable}
        className={cn(FIELD, "mt-1 resize-none text-[0.8rem] leading-relaxed text-ink-400")}
        onChange={(event) =>
          onChange(index, {
            ...section,
            keyPoints: event.target.value.split("\n"),
          })
        }
      />

      {editable ? (
        <div className="mt-1 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Move section ${index + 1} up`}
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
          >
            ↑
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Move section ${index + 1} down`}
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
          >
            ↓
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Remove section ${index + 1}`}
            disabled={total <= 1}
            className="ml-auto hover:not-disabled:text-danger"
            onClick={() => onRemove(index)}
          >
            Remove
          </Button>
        </div>
      ) : null}
    </li>
  );
});

export function OutlineEditor({
  outline,
  editable,
  isStreaming,
  isWriting,
  onChange,
  onApprove,
  onRestart,
}: {
  outline: Outline;
  editable: boolean;
  isStreaming: boolean;
  isWriting: boolean;
  onChange: (next: Outline) => void;
  onApprove: () => void;
  onRestart: () => void;
}) {
  const ids = useId();

  function updateSection(index: number, next: OutlineSection) {
    const sections = [...outline.sections];
    sections[index] = next;
    onChange({ ...outline, sections });
  }

  function moveSection(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= outline.sections.length) return;
    const sections = [...outline.sections];
    [sections[index], sections[target]] = [sections[target], sections[index]];
    onChange({ ...outline, sections });
  }

  function removeSection(index: number) {
    onChange({
      ...outline,
      sections: outline.sections.filter((_, i) => i !== index),
    });
  }

  function addSection() {
    onChange({
      ...outline,
      sections: [...outline.sections, { heading: "New section", keyPoints: [""] }],
    });
  }

  return (
    <section aria-labelledby={`${ids}-title`} className="flex flex-col gap-4">
      <header>
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-accent">
          {isStreaming ? "Planning…" : "Step 2 — your outline"}
        </p>
        <label htmlFor={`${ids}-title`} className="sr-only">
          Article title
        </label>
        <input
          id={`${ids}-title`}
          type="text"
          value={outline.title}
          disabled={!editable}
          autoComplete="off"
          className={cn(FIELD, "text-xl font-semibold tracking-tight text-ink-200")}
          onChange={(event) => onChange({ ...outline, title: event.target.value })}
        />
        <label htmlFor={`${ids}-angle`} className="sr-only">
          Article angle
        </label>
        <textarea
          id={`${ids}-angle`}
          rows={2}
          value={outline.angle}
          disabled={!editable}
          className={cn(FIELD, "mt-1 resize-none text-sm text-ink-400")}
          onChange={(event) => onChange({ ...outline, angle: event.target.value })}
        />
      </header>

      <ul className="flex flex-col gap-2">
        {outline.sections.map((section, index) => (
          <SectionRow
            // Index is the identity here: sections have no stable id and
            // reordering rewrites the whole array anyway.
            key={index}
            section={section}
            index={index}
            total={outline.sections.length}
            editable={editable}
            onChange={updateSection}
            onMove={moveSection}
            onRemove={removeSection}
          />
        ))}
      </ul>

      {editable ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={addSection}>
            + Add section
          </Button>
          <Button variant="ghost" size="sm" onClick={onRestart}>
            Start over
          </Button>
        </div>
      ) : null}

      <Button
        size="lg"
        disabled={!editable || isWriting || outline.sections.length === 0}
        onClick={onApprove}
        className="w-full"
      >
        {isWriting ? "Writing…" : "Write the article →"}
      </Button>
    </section>
  );
}
