/**
 * Canonical origin. Vercel injects VERCEL_PROJECT_PRODUCTION_URL, so the
 * sitemap and canonicals stay correct without hardcoding a domain that will
 * change the moment a real one is attached.
 */
export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/$/, "");

  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;

  return "http://localhost:3000";
}
