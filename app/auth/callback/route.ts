import { serverSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * Redirect to a same-origin path.
 *
 * The `Location` header is deliberately *relative*. The obvious version —
 * `NextResponse.redirect(new URL(path, new URL(request.url).origin))` — sends
 * the browser to whatever origin Next reconstructs for `request.url`, which is
 * not necessarily the host the request actually arrived on. When they differ,
 * this route sets the session cookie on one origin and then bounces the browser
 * to another, where that cookie is never sent: sign-in silently does nothing.
 * That is not hypothetical — apex vs `www`, a custom domain vs the
 * `*.vercel.app` URL, or `127.0.0.1` vs `localhost` in dev all trigger it.
 *
 * A relative Location is resolved by the browser against the URL it requested,
 * so the origin can never drift. It also sidesteps having to trust the `Host`
 * header to rebuild an absolute URL.
 */
function redirectTo(path: string): Response {
  return new Response(null, { status: 303, headers: { Location: path } });
}

/**
 * Where Supabase sends the browser back after a magic link or an OAuth round
 * trip. Exchanges the one-time code for a session cookie.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const redirect = url.searchParams.get("next") ?? "/";

  // Only same-origin relative paths — an attacker-supplied absolute URL here
  // would turn this route into an open redirect. `//evil.com` is protocol
  // relative and would leave the origin, so it is rejected too.
  const safePath =
    redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : "/";

  if (!code) return redirectTo("/?auth=missing_code");

  const supabase = await serverSupabase();
  if (!supabase) return redirectTo("/?auth=unconfigured");

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return redirectTo("/?auth=failed");

  return redirectTo(safePath);
}
