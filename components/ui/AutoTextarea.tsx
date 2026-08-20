"use client";

import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/cn";

/**
 * A textarea that is always exactly as tall as its content.
 *
 * The outline editor sized its boxes by counting values — `rows={2}` for the
 * angle, `rows={keyPoints.length}` for the points — which assumes one line per
 * value. In a ~26rem rail that assumption fails on the first real Vietnamese
 * outline: every field wrapped to two or three lines and grew its own
 * scrollbar, so the editable outline (the entire pitch of this product) showed
 * up clipped and scrollbar-striped.
 *
 * Measured in a layout effect rather than with CSS `field-sizing: content`,
 * which is still not everywhere, and rather than in an event handler, which
 * would miss the streamed updates that arrive as props during generation.
 */
export function AutoTextarea({
  value,
  className,
  singleLine = false,
  onKeyDown,
  ...props
}: Omit<React.ComponentPropsWithoutRef<"textarea">, "rows"> & {
  value: string;
  /**
   * For fields that are semantically one line but need to wrap — a title, a
   * section heading. Without it a textarea quietly accepts Enter and puts a
   * newline inside a value that is rendered as a single `##` heading.
   */
  singleLine?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Collapse first: scrollHeight can only report a box at least as tall as
    // the one it is already in, so measuring without this makes it monotonic.
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      className={cn("resize-none overflow-hidden", className)}
      onKeyDown={(event) => {
        if (singleLine && event.key === "Enter") event.preventDefault();
        onKeyDown?.(event);
      }}
      {...props}
    />
  );
}
