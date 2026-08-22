"use client";

import { useTranslations } from "next-intl";
import { memo, useId, useRef, useState } from "react";
import { AutoTextarea } from "@/components/ui/AutoTextarea";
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
  markKind,
  onChange,
  onHeadingCommitted,
  onMove,
  onRemove,
}: {
  section: OutlineSection;
  index: number;
  total: number;
  editable: boolean;
  markKind: "edited" | "moved" | undefined;
  onChange: (index: number, next: OutlineSection) => void;
  onHeadingCommitted: (index: number) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
}) {
  const t = useTranslations("studio.outlineEditor");
  const ids = useId();
  const headingId = `${ids}-heading`;
  const pointsId = `${ids}-points`;

  // Captured on focus, compared on blur — the "edited" mark should land once
  // an edit settles, not flash on every keystroke the way onChange would.
  const headingAtFocusRef = useRef(section.heading);

  return (
    <li className="group relative rounded-xl border border-ink-800 bg-ink-850/40 p-3 pl-10 transition-colors hover:border-ink-700 hover:bg-ink-850/70">
      <span
        aria-hidden="true"
        className="absolute left-3 top-3.5 font-mono text-xs text-ink-600"
      >
        {String(index + 1).padStart(2, "0")}
      </span>

      {markKind ? (
        <div className="mb-1">
          <span className="editorial-mark">
            {markKind === "edited" ? "✎ " + t("editedMark") : "↻ " + t("movedMark")}
          </span>
        </div>
      ) : null}

      <label htmlFor={headingId} className="sr-only">
        {t("sectionHeading", { n: index + 1 })}
      </label>
      {/* A textarea, not an input: headings run long in Vietnamese and this
          rail is ~28rem wide, so an input scrolls the end of the heading out
          of sight with no indication there is more. */}
      <AutoTextarea
        id={headingId}
        singleLine
        value={section.heading}
        disabled={!editable}
        spellCheck={false}
        className={cn(FIELD, "text-[0.95rem] font-medium leading-snug")}
        onChange={(event) =>
          onChange(index, { ...section, heading: event.target.value })
        }
        onFocus={() => {
          headingAtFocusRef.current = section.heading;
        }}
        onBlur={() => {
          if (section.heading !== headingAtFocusRef.current) {
            onHeadingCommitted(index);
          }
        }}
      />

      <label htmlFor={pointsId} className="sr-only">
        {t("sectionKeyPoints", { n: index + 1 })}
      </label>
      <AutoTextarea
        id={pointsId}
        value={section.keyPoints.join("\n")}
        disabled={!editable}
        className={cn(FIELD, "mt-1 text-[0.8rem] leading-relaxed text-ink-400")}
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
            aria-label={t("moveUp", { n: index + 1 })}
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
          >
            ↑
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t("moveDown", { n: index + 1 })}
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
          >
            ↓
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t("removeSection", { n: index + 1 })}
            disabled={total <= 1}
            className="ml-auto hover:not-disabled:text-danger"
            onClick={() => onRemove(index)}
          >
            {t("remove")}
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
  const t = useTranslations("studio.outlineEditor");
  const ids = useId();

  // Transient "a red pen touched this" marks — cleared on their own timer,
  // one per row, so a second edit/move on the same row restarts its own
  // timer instead of stacking or clearing early.
  const [marks, setMarks] = useState<Record<number, "edited" | "moved">>({});
  const markTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});

  function flashMark(indexes: number[], kind: "edited" | "moved") {
    setMarks((current) => {
      const next = { ...current };
      for (const index of indexes) next[index] = kind;
      return next;
    });
    for (const index of indexes) {
      clearTimeout(markTimers.current[index]);
      markTimers.current[index] = setTimeout(() => {
        setMarks((current) => {
          if (current[index] !== kind) return current;
          const next = { ...current };
          delete next[index];
          return next;
        });
      }, 1000);
    }
  }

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
    flashMark([index, target], "moved");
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
      sections: [...outline.sections, { heading: t("newSectionDefault"), keyPoints: [""] }],
    });
  }

  return (
    <section aria-labelledby={`${ids}-title`} className="flex flex-col gap-4">
      <header>
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-accent">
          {isStreaming ? t("planning") : t("step2")}
        </p>
        <label htmlFor={`${ids}-title`} className="sr-only">
          {t("articleTitle")}
        </label>
        <AutoTextarea
          id={`${ids}-title`}
          singleLine
          value={outline.title}
          disabled={!editable}
          spellCheck={false}
          className={cn(
            FIELD,
            "text-xl font-semibold leading-snug tracking-tight text-ink-200",
          )}
          onChange={(event) => onChange({ ...outline, title: event.target.value })}
        />
        <label htmlFor={`${ids}-angle`} className="sr-only">
          {t("articleAngle")}
        </label>
        <AutoTextarea
          id={`${ids}-angle`}
          value={outline.angle}
          disabled={!editable}
          className={cn(FIELD, "mt-1 text-sm leading-relaxed text-ink-400")}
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
            markKind={marks[index]}
            onChange={updateSection}
            onHeadingCommitted={(i) => flashMark([i], "edited")}
            onMove={moveSection}
            onRemove={removeSection}
          />
        ))}
      </ul>

      {editable ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={addSection}>
            {t("addSection")}
          </Button>
          <Button variant="ghost" size="sm" onClick={onRestart}>
            {t("startOver")}
          </Button>
        </div>
      ) : null}

      <Button
        size="lg"
        disabled={!editable || isWriting || outline.sections.length === 0}
        onClick={onApprove}
        className="w-full"
      >
        {isWriting ? t("writing") : t("writeTheArticle")}
      </Button>
    </section>
  );
}
