import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export type RateLimitResult = {
  success: boolean;
  limit: number;
  remaining: number;
  /** Epoch ms when the window resets. */
  reset: number;
};

export type RateLimitOptions = {
  /** Keeps separate budgets from sharing a counter. */
  namespace: string;
  limit: number;
};

export function articleLimit(): number {
  const parsed = Number.parseInt(process.env.RATE_LIMIT_PER_DAY ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
}

export function chatLimit(): number {
  const parsed = Number.parseInt(process.env.RATE_LIMIT_CHAT_PER_DAY ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 20;
}

// One Ratelimit per namespace+limit. Building these per request would defeat
// their own caching and open a new Redis client every time.
const limiters = new Map<string, Ratelimit>();
let redis: Redis | null | undefined;

function redisClient(): Redis | null {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  redis = url && token ? new Redis({ url, token }) : null;
  return redis;
}

function upstashLimiter(options: RateLimitOptions): Ratelimit | null {
  const client = redisClient();
  if (!client) return null;

  const key = `${options.namespace}:${options.limit}`;
  const existing = limiters.get(key);
  if (existing) return existing;

  const limiter = new Ratelimit({
    redis: client,
    limiter: Ratelimit.slidingWindow(options.limit, "1 d"),
    prefix: `aiwriter:${options.namespace}`,
    analytics: false,
  });
  limiters.set(key, limiter);
  return limiter;
}

/**
 * Fallback for local dev and for deploys without Redis configured. It only
 * holds within a single serverless instance, so it is a speed bump rather than
 * a limit — see README before relying on it in production.
 */
const memory = new Map<string, { count: number; reset: number }>();
const DAY_MS = 24 * 60 * 60 * 1000;

function memoryLimiter(key: string, limit: number): RateLimitResult {
  const now = Date.now();
  const entry = memory.get(key);

  if (!entry || entry.reset <= now) {
    // Opportunistic sweep; this map would otherwise grow without bound.
    if (memory.size > 5000) {
      for (const [k, v] of memory) if (v.reset <= now) memory.delete(k);
    }
    const fresh = { count: 1, reset: now + DAY_MS };
    memory.set(key, fresh);
    return { success: true, limit, remaining: limit - 1, reset: fresh.reset };
  }

  entry.count += 1;
  return {
    success: entry.count <= limit,
    limit,
    remaining: Math.max(0, limit - entry.count),
    reset: entry.reset,
  };
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "anonymous";
}

export async function checkRateLimit(
  req: Request,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  const ip = clientIp(req);
  const limiter = upstashLimiter(options);
  if (!limiter) return memoryLimiter(`${options.namespace}:${ip}`, options.limit);

  const { success, limit, remaining, reset } = await limiter.limit(ip);
  return { success, limit, remaining, reset };
}
