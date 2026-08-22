"use client";

import { useEffect, type RefObject } from "react";

const BLOCK_TAGS = new Set([
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "P",
  "UL",
  "OL",
  "BLOCKQUOTE",
  "PRE",
  "TABLE",
]);

/**
 * Marks each new top-level block that lands inside `containerRef` with
 * `.ink-in` (see app/globals.css) as streaming markdown grows — the article
 * "developing" line by line instead of the whole blob re-fading in.
 *
 * Streamdown re-renders the article on every token, so this watches actual
 * DOM mutations rather than diffing the markdown string itself. Filtering by
 * tag name (not depth) keeps it correct regardless of how deeply Streamdown
 * nests its wrapper elements; a WeakSet keeps a node from being re-animated
 * if more than one mutation record touches it in the same batch.
 */
export function useInkReveal(
  containerRef: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const container = containerRef.current;
    if (!enabled || !container) return;

    const seen = new WeakSet<Node>();

    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (
            node.nodeType === Node.ELEMENT_NODE &&
            BLOCK_TAGS.has((node as Element).tagName) &&
            !seen.has(node)
          ) {
            seen.add(node);
            (node as Element).classList.add("ink-in");
          }
        }
      }
    });

    observer.observe(container, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [containerRef, enabled]);
}
