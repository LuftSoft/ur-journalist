import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM at rest for third-party CMS credentials (WordPress application
 * passwords, Ghost admin API keys).
 *
 * RLS is not the relevant defense here — publish_targets grants `authenticated`
 * nothing at all (see the migration), so a policy bug can't leak this table.
 * What this guards against is a database dump: without
 * CREDENTIALS_ENCRYPTION_KEY, a leaked table is a list of site URLs and
 * ciphertext, not a list of working credentials to other people's websites.
 *
 * Server-only — importing `node:crypto` into a client component fails the
 * build, which is the enforcement mechanism.
 */

const IV_LENGTH = 12; // bytes, GCM standard
const AUTH_TAG_LENGTH = 16; // bytes

function encryptionKey(): Buffer {
  const raw = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error(
      "CREDENTIALS_ENCRYPTION_KEY is not set. Generate one with: " +
        `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`,
    );
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error(
      `CREDENTIALS_ENCRYPTION_KEY must decode to 32 bytes (AES-256); got ${key.length}.`,
    );
  }
  return key;
}

/**
 * iv + auth tag + ciphertext, concatenated and base64-encoded into one
 * column. A fresh random iv every call, so encrypting the same secret twice
 * never produces the same blob — required for GCM to stay secure when a key
 * is reused across many rows, which this key is.
 */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString("base64");
}

export function decryptSecret(blob: string): string {
  const raw = Buffer.from(blob, "base64");
  const iv = raw.subarray(0, IV_LENGTH);
  const authTag = raw.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = raw.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
    "utf8",
  );
}
