import { apiKeyLimit, checkRateLimit, type RateLimitResult } from "@/lib/rate-limit";
import { resolveApiKey } from "./store";

type ApiKeyAuthOk = { ok: true; userId: string; keyId: string; rate: RateLimitResult };
type ApiKeyAuthFail = { ok: false; response: Response };

function json(body: unknown, status: number, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function apiKeyRateLimitHeaders(result: RateLimitResult): HeadersInit {
  return {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(result.reset),
  };
}

/**
 * Bearer auth for the public API — Task 2 in docs/growth-directions.md.
 * `/v1/*` routes (Task 4, not built yet) call this first, the same way
 * every UI generation route starts at `guard()` in lib/guard.ts.
 *
 * Error shape is `{ error: { code, message } }`, not `guard()`'s
 * `{ error: string }` — docs/growth-directions.md's own API-surface rules
 * ask for "a stable machine-readable code, human message" on a public
 * surface other people's code parses, which the UI's own routes never
 * needed since only this app's own fetch calls read their errors.
 *
 * Quota is per-key, deliberately not lib/quota.ts's per-user UI quota: a
 * script hammering the API on a stolen or shared key must not be able to
 * exhaust the same budget a signed-in browser session relies on, and vice
 * versa.
 */
export async function apiKeyGuard(req: Request): Promise<ApiKeyAuthOk | ApiKeyAuthFail> {
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) {
    return {
      ok: false,
      response: json(
        {
          error: {
            code: "unauthorized",
            message: "Missing or malformed Authorization header. Expected: Bearer <api key>.",
          },
        },
        401,
      ),
    };
  }

  const resolved = await resolveApiKey(match[1]);
  if (!resolved) {
    return {
      ok: false,
      response: json(
        { error: { code: "unauthorized", message: "Invalid or revoked API key." } },
        401,
      ),
    };
  }

  const rate = await checkRateLimit(req, {
    namespace: "api-key",
    limit: apiKeyLimit(),
    identifier: resolved.keyId,
  });

  if (!rate.success) {
    return {
      ok: false,
      response: json(
        {
          error: {
            code: "rate_limited",
            message: `API key limit reached (${rate.limit}/day).`,
          },
        },
        429,
        apiKeyRateLimitHeaders(rate),
      ),
    };
  }

  return { ok: true, userId: resolved.userId, keyId: resolved.keyId, rate };
}
