"use client";

import { Streamdown } from "streamdown";

/**
 * Loaded via next/dynamic — the markdown pipeline and its syntax highlighter
 * are the heaviest modules in the bundle and are not needed for first paint.
 */
export default function Markdown({
  content,
  streaming,
}: {
  content: string;
  streaming: boolean;
}) {
  return (
    <Streamdown
      className="prose-paper"
      mode={streaming ? "streaming" : "static"}
      parseIncompleteMarkdown
    >
      {content}
    </Streamdown>
  );
}
