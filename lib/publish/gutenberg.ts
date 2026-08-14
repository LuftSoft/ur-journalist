import { marked, type Token, type Tokens } from "marked";

/**
 * A basic markdown → Gutenberg-blocks pass — Task 3 in
 * docs/growth-directions.md, the piece flagged as the real work in WordPress
 * publishing. Posting raw HTML through the REST API (what lib/publish/wordpress.ts
 * did before this) is readable and publishable, but the block editor renders
 * it as one opaque "Classic" block — editable as a blob, not block-by-block.
 *
 * This covers the block types an outline-first generated article actually
 * produces: headings, paragraphs, lists, blockquotes, code, and rules.
 * Anything without a direct mapping (tables, raw HTML passthrough) falls
 * through to a `wp:html` block rather than being silently dropped — not full
 * fidelity, but nothing the model wrote disappears.
 */
export async function markdownToGutenberg(markdown: string): Promise<string> {
  const tokens = marked.lexer(markdown);
  const blocks: string[] = [];

  for (const token of tokens) {
    const block = await tokenToBlock(token);
    if (block) blocks.push(block);
  }

  return blocks.join("\n\n");
}

function wrap(blockName: string, attrs: Record<string, unknown> | null, html: string): string {
  const json = attrs && Object.keys(attrs).length > 0 ? ` ${JSON.stringify(attrs)}` : "";
  return `<!-- wp:${blockName}${json} -->\n${html.trim()}\n<!-- /wp:${blockName} -->`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function tokenToBlock(token: Token): Promise<string> {
  switch (token.type) {
    case "heading": {
      const heading = token as Tokens.Heading;
      const html = await marked.parseInline(heading.text);
      return wrap("heading", { level: heading.depth }, `<h${heading.depth}>${html}</h${heading.depth}>`);
    }

    case "paragraph": {
      const paragraph = token as Tokens.Paragraph;
      const html = await marked.parseInline(paragraph.text);
      return wrap("paragraph", null, `<p>${html}</p>`);
    }

    case "blockquote": {
      const blockquote = token as Tokens.Blockquote;
      const html = await marked.parser(blockquote.tokens);
      return wrap("quote", null, `<blockquote class="wp-block-quote">${html}</blockquote>`);
    }

    case "list": {
      const list = token as Tokens.List;
      const tag = list.ordered ? "ol" : "ul";
      const items = await Promise.all(
        list.items.map(async (item) => `<li>${await marked.parseInline(item.text)}</li>`),
      );
      return wrap("list", list.ordered ? { ordered: true } : null, `<${tag}>${items.join("")}</${tag}>`);
    }

    case "code": {
      const code = token as Tokens.Code;
      return wrap("code", null, `<pre class="wp-block-code"><code>${escapeHtml(code.text)}</code></pre>`);
    }

    case "hr":
      return wrap("separator", null, `<hr class="wp-block-separator"/>`);

    case "space":
    case "def":
      return "";

    default: {
      // No direct Gutenberg block for this token (tables, raw HTML passthrough,
      // footnotes, ...). Render it and keep it rather than drop it silently.
      const html = await marked.parser([token]);
      return html.trim() ? wrap("html", null, html) : "";
    }
  }
}
