import { createHash, randomBytes } from "node:crypto";

/**
 * `blw_live_<random>` — the prefix names the app (Blog Writer) and the
 * environment, the same shape docs/growth-directions.md specifies. There's
 * no `blw_test_` yet; add one the day a sandbox mode exists rather than
 * before.
 */
const KEY_PREFIX = "blw_live_";

/** Characters of the secret kept visible in `prefix` — enough to recognize a key in a list, not enough to be useful to anyone else. */
const VISIBLE_SECRET_CHARS = 8;

export type GeneratedApiKey = {
  /** The full secret. Shown to the user exactly once, at creation — never stored. */
  key: string;
  /** Stored in the clear. */
  prefix: string;
  /** SHA-256 of `key`, stored instead of the key itself. */
  hash: string;
};

export function generateApiKey(): GeneratedApiKey {
  const secret = randomBytes(24).toString("base64url");
  const key = `${KEY_PREFIX}${secret}`;
  return {
    key,
    prefix: key.slice(0, KEY_PREFIX.length + VISIBLE_SECRET_CHARS),
    hash: hashApiKey(key),
  };
}

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}
