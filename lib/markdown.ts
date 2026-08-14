/** Words per minute used for the reading-time estimate. */
const WPM = 220;

const MD_NOISE = /(```[\s\S]*?```)|(`[^`]*`)|([#>*_~\-\[\]()!])/g;
const WHITESPACE = /\s+/;

export function wordCount(markdown: string): number {
  if (!markdown) return 0;
  const plain = markdown.replace(MD_NOISE, " ").trim();
  if (!plain) return 0;
  return plain.split(WHITESPACE).length;
}

export function readingTimeMinutes(markdown: string): number {
  return Math.max(1, Math.round(wordCount(markdown) / WPM));
}

/**
 * Splits a finished article into its "## " sections, keeping anything before
 * the first one (the title and any lede) as the head. Used so a single section
 * can be regenerated and spliced back in without touching the rest.
 */
export function splitSections(markdown: string): {
  head: string;
  sections: string[];
} {
  const lines = markdown.split("\n");
  const head: string[] = [];
  const sections: string[] = [];
  let current: string[] | null = null;

  for (const line of lines) {
    if (line.startsWith("## ")) {
      if (current) sections.push(current.join("\n"));
      current = [line];
    } else if (current) {
      current.push(line);
    } else {
      head.push(line);
    }
  }
  if (current) sections.push(current.join("\n"));

  return { head: head.join("\n"), sections };
}

export function replaceSection(
  markdown: string,
  index: number,
  replacement: string,
): string {
  const { head, sections } = splitSections(markdown);
  if (index < 0 || index >= sections.length) return markdown;
  sections[index] = replacement.trim();
  return [head.trimEnd(), ...sections].filter(Boolean).join("\n\n");
}

export function downloadFile(
  filename: string,
  contents: string,
  mime: string,
): void {
  const url = URL.createObjectURL(new Blob([contents], { type: mime }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** The article's own "# Title" line — used wherever a title is needed apart from the body. */
export function articleTitle(markdown: string): string {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match?.[1]?.trim() ?? "article";
}

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
