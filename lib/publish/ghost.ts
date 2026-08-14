import { createHmac } from "node:crypto";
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
 * Ghost Admin API (`/ghost/api/admin/posts/`), authenticated with a
 * short-lived JWT signed from the site's Admin API Key — generated in Ghost
 * Admin → Settings → Integrations → Custom Integration, shape `id:secret`.
 * Stored in the same `secret` field WordPress's application password uses;
 * `username` stays unused for this provider (see the comment on
 * `Credentials` in types.ts).
 *
 * Ghost's own editor is Lexical, not Gutenberg — there's no blocks converter
 * to write here the way lib/publish/gutenberg.ts exists for WordPress.
 * `?source=html` asks Ghost to convert HTML to its internal format itself,
 * so `content` is plain `marked`-rendered HTML.
 */

const ADMIN_API_VERSION = "v5.0";
const JWT_TTL_SECONDS = 5 * 60; // Ghost rejects a token whose exp is further out.

function parseApiKey(secret: string): { id: string; secretHex: string } {
  const [id, secretHex] = secret.split(":");
  if (!id || !secretHex) {
    throw new Error('Ghost Admin API Key must be in "id:secret" form.');
  }
  return { id, secretHex };
}

function base64url(input: Buffer): string {
  return input.toString("base64url");
}

function signAdminToken(secret: string): string {
  const { id, secretHex } = parseApiKey(secret);
  const header = { alg: "HS256", typ: "JWT", kid: id };
  const now = Math.floor(Date.now() / 1000);
  const payload = { iat: now, exp: now + JWT_TTL_SECONDS, aud: "/admin/" };

  const headerB64 = base64url(Buffer.from(JSON.stringify(header)));
  const payloadB64 = base64url(Buffer.from(JSON.stringify(payload)));
  const signature = createHmac("sha256", Buffer.from(secretHex, "hex"))
    .update(`${headerB64}.${payloadB64}`)
    .digest();

  return `${headerB64}.${payloadB64}.${base64url(signature)}`;
}

function adminHeaders(credentials: Credentials): Record<string, string> {
  return {
    "content-type": "application/json",
    authorization: `Ghost ${signAdminToken(credentials.secret)}`,
    "Accept-Version": ADMIN_API_VERSION,
  };
}

type GhostErrorPayload = { errors?: Array<{ message?: unknown }> };

function ghostErrorMessage(status: number, payload: unknown): string {
  const message =
    payload && typeof payload === "object"
      ? (payload as GhostErrorPayload).errors?.[0]?.message
      : null;
  const text = typeof message === "string" ? message : null;

  if (status === 401 || status === 403) {
    return text ?? "Ghost rejected the Admin API Key.";
  }
  if (status === 404) {
    return "Ghost Admin API not found at this URL — check the site address.";
  }
  return text ?? `Ghost returned an error (HTTP ${status}).`;
}

function extractTitle(markdown: string): string {
  const match = /^#\s+(.+)$/m.exec(markdown);
  return match?.[1]?.trim() || "Untitled";
}

/** The H1 becomes the post title field; leaving it in the body would show it twice. */
function stripLeadingTitle(markdown: string): string {
  return markdown.replace(/^#\s+.+\n+/, "");
}

async function verify(credentials: Credentials): Promise<VerifyResult> {
  try {
    const site = assertPublicHttpUrl(credentials.siteUrl);
    const endpoint = new URL("/ghost/api/admin/users/me/", site);

    const response = await fetch(endpoint, {
      headers: adminHeaders(credentials),
      signal: AbortSignal.timeout(10_000),
    });

    if (response.ok) return { ok: true };
    const payload = await response.json().catch(() => null);
    return { ok: false, reason: ghostErrorMessage(response.status, payload) };
  } catch (caught) {
    return {
      ok: false,
      reason: caught instanceof Error ? caught.message : "Could not reach the site.",
    };
  }
}

type GhostPost = { id?: unknown; url?: unknown; updated_at?: unknown };
type GhostPostsPayload = { posts?: GhostPost[] };

function firstPost(payload: unknown): GhostPost | undefined {
  return (payload as GhostPostsPayload | null)?.posts?.[0];
}

async function publish({
  article,
  credentials,
  mode,
  remoteId,
}: PublishInput): Promise<PublishResult> {
  const site = assertPublicHttpUrl(credentials.siteUrl);
  const title = article.title || extractTitle(article.markdown);
  const { marked } = await import("marked");
  const html = await marked.parse(stripLeadingTitle(article.markdown));
  const status = mode === "publish" ? "published" : "draft";
  const headers = adminHeaders(credentials);

  if (remoteId) {
    // Ghost requires the post's current updated_at on every update, to
    // detect a concurrent edit — there's no way around fetching it first,
    // it's part of Ghost's own optimistic-concurrency contract.
    const getEndpoint = new URL(`/ghost/api/admin/posts/${remoteId}/`, site);
    const current = await fetch(getEndpoint, {
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    const currentPayload = await current.json().catch(() => null);
    if (!current.ok) throw new Error(ghostErrorMessage(current.status, currentPayload));

    const updatedAt = firstPost(currentPayload)?.updated_at;
    const putEndpoint = new URL(
      `/ghost/api/admin/posts/${remoteId}/?source=html`,
      site,
    );
    const response = await fetch(putEndpoint, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        posts: [{ title, html, status, updated_at: updatedAt }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(ghostErrorMessage(response.status, payload));

    const post = firstPost(payload);
    if (typeof post?.id !== "string" && typeof post?.id !== "number") {
      throw new Error("Ghost accepted the update but returned no id.");
    }
    return {
      remoteId: String(post.id),
      url: typeof post.url === "string" ? post.url : putEndpoint.toString(),
    };
  }

  const postEndpoint = new URL("/ghost/api/admin/posts/?source=html", site);
  const response = await fetch(postEndpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ posts: [{ title, html, status }] }),
    signal: AbortSignal.timeout(20_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(ghostErrorMessage(response.status, payload));

  const post = firstPost(payload);
  if (typeof post?.id !== "string" && typeof post?.id !== "number") {
    throw new Error("Ghost accepted the post but returned no id.");
  }
  return {
    remoteId: String(post.id),
    url: typeof post.url === "string" ? post.url : postEndpoint.toString(),
  };
}

export const ghostPublisher: Publisher = { id: "ghost", publish, verify };

registerPublisher(ghostPublisher);
