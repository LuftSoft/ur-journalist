import { markdownToGutenberg } from "./gutenberg";
import { registerPublisher } from "./registry";
import type {
  Credentials,
  Publisher,
  PublishInput,
  PublishResult,
  VerifyResult,
} from "./types";
import { assertPublicHttpUrl } from "./url-safety";

/**
 * WordPress REST API (`/wp-json/wp/v2/posts`) over Basic auth with an
 * application password — chosen over OAuth because it's a token any
 * WordPress admin can generate from their own profile page, no app
 * registration with WordPress.com required.
 *
 * `content` goes through lib/publish/gutenberg.ts's basic markdown → blocks
 * pass rather than raw HTML, so the block editor recognizes headings,
 * paragraphs, lists etc. as native blocks. That converter isn't full
 * fidelity (see its own doc comment); this connector doesn't need to know
 * that detail, only that it produces block-annotated HTML.
 */

function basicAuthHeader(credentials: Credentials): string {
  const token = Buffer.from(
    `${credentials.username}:${credentials.secret}`,
  ).toString("base64");
  return `Basic ${token}`;
}

function extractTitle(markdown: string): string {
  const match = /^#\s+(.+)$/m.exec(markdown);
  return match?.[1]?.trim() || "Untitled";
}

/** The H1 becomes the post title field; leaving it in the body would show it twice. */
function stripLeadingTitle(markdown: string): string {
  return markdown.replace(/^#\s+.+\n+/, "");
}

type WordPressErrorPayload = { message?: unknown; code?: unknown };

function wordpressErrorMessage(status: number, payload: unknown): string {
  const message =
    payload && typeof payload === "object"
      ? (payload as WordPressErrorPayload).message
      : null;
  const text = typeof message === "string" ? message : null;

  if (status === 401 || status === 403) {
    return text ?? "WordPress rejected the username or application password.";
  }
  if (status === 404) {
    return "WordPress REST API not found at this URL — check the site address.";
  }
  return text ?? `WordPress returned an error (HTTP ${status}).`;
}

async function verify(credentials: Credentials): Promise<VerifyResult> {
  try {
    const site = assertPublicHttpUrl(credentials.siteUrl);
    const endpoint = new URL("/wp-json/wp/v2/users/me", site);

    const response = await fetch(endpoint, {
      headers: { authorization: basicAuthHeader(credentials) },
      signal: AbortSignal.timeout(10_000),
    });

    if (response.ok) return { ok: true };

    const payload = await response.json().catch(() => null);
    return { ok: false, reason: wordpressErrorMessage(response.status, payload) };
  } catch (caught) {
    return {
      ok: false,
      reason: caught instanceof Error ? caught.message : "Could not reach the site.",
    };
  }
}

async function publish({
  article,
  credentials,
  mode,
  remoteId,
}: PublishInput): Promise<PublishResult> {
  const site = assertPublicHttpUrl(credentials.siteUrl);
  // A stored remoteId turns this into an update, never a second create — the
  // republish contract from docs/growth-directions.md ("republish updates,
  // never duplicates").
  const endpoint = new URL(
    remoteId ? `/wp-json/wp/v2/posts/${remoteId}` : "/wp-json/wp/v2/posts",
    site,
  );

  const title = article.title || extractTitle(article.markdown);
  const content = await markdownToGutenberg(stripLeadingTitle(article.markdown));

  const response = await fetch(endpoint, {
    method: "POST", // WordPress's REST API uses POST for both create and update-by-id.
    headers: {
      "content-type": "application/json",
      authorization: basicAuthHeader(credentials),
    },
    body: JSON.stringify({
      title,
      content,
      status: mode === "publish" ? "publish" : "draft",
    }),
    signal: AbortSignal.timeout(20_000),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(wordpressErrorMessage(response.status, payload));
  }

  const id = (payload as { id?: unknown } | null)?.id;
  const link = (payload as { link?: unknown } | null)?.link;
  if (typeof id !== "number" && typeof id !== "string") {
    throw new Error("WordPress accepted the post but returned no id.");
  }

  return {
    remoteId: String(id),
    url: typeof link === "string" ? link : endpoint.toString(),
  };
}

export const wordpressPublisher: Publisher = { id: "wordpress", publish, verify };

registerPublisher(wordpressPublisher);
