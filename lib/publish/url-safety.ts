/**
 * publish() and verify() make an outbound request to a URL the user supplies
 * — a textbook SSRF vector the moment the server has network egress the
 * browser doesn't. This is not a full DNS-rebinding defense (a hostname could
 * still resolve to a private address after this check runs), but it stops
 * the easy cases: localhost, RFC1918 ranges, and 169.254.169.254, which is
 * the cloud metadata endpoint on AWS/GCP and the address most SSRF payloads
 * try first.
 */

const BLOCKED_HOSTNAMES = new Set(["localhost", "0.0.0.0", "::1", "::"]);

function isPrivateIPv4(hostname: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local, incl. cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  return false;
}

export function assertPublicHttpUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Site URL is not a valid URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Site URL must start with http:// or https://.");
  }

  const hostname = url.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".local") ||
    isPrivateIPv4(hostname)
  ) {
    throw new Error("Site URL must not point at a local or private address.");
  }

  return url;
}
