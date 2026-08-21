import { getTranslations } from "next-intl/server";
import type { z } from "zod";
import { chatDisabledReason, generationDisabledReason } from "./ai/provider";
import { checkQuota, recordUsage, type QuotaResult } from "./quota";
import { chatLimit, checkRateLimit } from "./rate-limit";
import { currentUserId } from "./supabase/server";

// Route Handlers aren't nested under a locale segment (see i18n/request.ts's
// own comment on why), so there's no request-scoped locale to read here —
// pass it explicitly. Fixed to "en" until a second locale actually exists.
function errorMessages() {
  return getTranslations({ locale: "en", namespace: "errors" });
}

type GuardOk<T> = { ok: true; data: T; rate: QuotaResult; userId: string | null };
type GuardFail = { ok: false; response: Response };

function json(body: unknown, status: number, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function rateLimitHeaders(result: QuotaResult): HeadersInit {
  return {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(result.reset),
    "X-RateLimit-Scope": result.scope,
  };
}

/**
 * Every generation route starts here: kill switch, quota, body validation.
 *
 * The session lookup and the body read are independent, so both are started
 * before either is awaited — this app's whole perceived quality is
 * time-to-first-token, and serialising two round trips costs real milliseconds.
 */
export async function guard<S extends z.ZodType>(
  req: Request,
  schema: S,
  kind: string,
): Promise<GuardOk<z.infer<S>> | GuardFail> {
  const disabled = await generationDisabledReason();
  if (disabled) return { ok: false, response: json({ error: disabled }, 503) };

  const userPromise = currentUserId();
  const bodyPromise = req.json().catch(() => null);
  const tPromise = errorMessages();

  const [userId, body, t] = await Promise.all([userPromise, bodyPromise, tPromise]);
  const rate = await checkQuota(req, userId);

  if (!rate.success) {
    const hours = Math.max(
      1,
      Math.ceil((rate.reset - Date.now()) / (60 * 60 * 1000)),
    );
    return {
      ok: false,
      response: json(
        {
          error:
            rate.scope === "user"
              ? t("quotaExceededUser", { limit: rate.limit, hours })
              : t("quotaExceededAnon", { limit: rate.limit, hours }),
          rateLimited: true,
          canSignInForMore: rate.scope === "ip",
        },
        429,
        rateLimitHeaders(rate),
      ),
    };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      response: json(
        { error: t("invalidRequest"), issues: parsed.error.issues },
        400,
      ),
    };
  }

  // Fire-and-forget: usage accounting must not sit in front of the model call.
  void recordUsage(userId, kind);

  return { ok: true, data: parsed.data, rate, userId };
}

/**
 * The chat widget's own gate.
 *
 * Kept separate from `guard` rather than folded in behind an options object,
 * because almost every decision differs: its own kill switch, its own much
 * tighter IP budget in its own namespace, no per-user quota, and no
 * generation_events row. Chat turns are far cheaper to spam than articles, so
 * sharing the article budget would let a bot exhaust a real user's quota.
 */
export async function chatGuard<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<GuardOk<z.infer<S>> | GuardFail> {
  const disabled = await chatDisabledReason();
  if (disabled) return { ok: false, response: json({ error: disabled }, 503) };

  const body = await req.json().catch(() => null);
  const t = await errorMessages();

  const limit = await checkRateLimit(req, {
    namespace: "chat",
    limit: chatLimit(),
  });

  if (!limit.success) {
    return {
      ok: false,
      response: json(
        {
          error: t("chatLimitReached"),
          rateLimited: true,
        },
        429,
        rateLimitHeaders({ ...limit, scope: "ip" }),
      ),
    };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      response: json({ error: t("invalidRequest") }, 400),
    };
  }

  return {
    ok: true,
    data: parsed.data,
    rate: { ...limit, scope: "ip" },
    userId: null,
  };
}
