"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { SeoMeta } from "@/lib/ai/schemas";
import { downloadFile, slugify } from "@/lib/markdown";

function articleTitle(markdown: string): string {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match?.[1]?.trim() ?? "article";
}

async function toHtmlDocument(markdown: string, title: string) {
  // marked is only needed the moment someone exports HTML, so it stays out of
  // the initial bundle entirely.
  const { marked } = await import("marked");
  const body = await marked.parse(markdown);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { max-width: 42rem; margin: 3rem auto; padding: 0 1.25rem;
         font: 17px/1.7 Georgia, "Times New Roman", serif; color: #1c1a17; }
  h1, h2, h3 { line-height: 1.2; letter-spacing: -0.01em; }
  pre { background: #f4f2ee; padding: 1rem; border-radius: 8px; overflow-x: auto; }
  code { font-family: ui-monospace, monospace; font-size: 0.9em; }
  blockquote { border-left: 3px solid #e9e3d8; margin-left: 0; padding-left: 1rem; color: #6b6459; }
</style>
</head>
<body>
${body}
</body>
</html>`;
}

export function ExportBar({
  markdown,
  seo,
  disabled,
}: {
  markdown: string;
  seo: SeoMeta | null;
  disabled: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const baseName = seo?.slug || slugify(articleTitle(markdown)) || "article";

  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard denied (insecure context or permissions) — the download
      // buttons still work, so this needs no error UI of its own.
    }
  }

  async function downloadHtml() {
    const title = articleTitle(markdown);
    downloadFile(
      `${baseName}.html`,
      await toHtmlDocument(markdown, title),
      "text/html;charset=utf-8",
    );
  }

  return (
    <>
      <Button
        variant="paper"
        size="sm"
        disabled={disabled}
        onClick={copyMarkdown}
      >
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </Button>
      <Button
        variant="paper"
        size="sm"
        disabled={disabled}
        onClick={() =>
          downloadFile(`${baseName}.md`, markdown, "text/markdown;charset=utf-8")
        }
      >
        .md
      </Button>
      <Button
        variant="paper"
        size="sm"
        disabled={disabled}
        onClick={downloadHtml}
      >
        .html
      </Button>
    </>
  );
}
