/**
 * Centralized utility to extract a domain/host name from HTTP request headers.
 * Looks for custom domain headers, referer/origin parameters, and host headers.
 */
export function getDomainFromHeaders(request: Request): string | null {
  const headers = request.headers;

  // 1. Direct custom headers
  const xDomain = headers.get('x-domain') || headers.get('domain');
  if (xDomain) {
    return xDomain.trim();
  }

  // 2. Referer header (parse host/domain)
  const referer = headers.get('referer');
  if (referer) {
    try {
      const url = new URL(referer);
      return url.hostname;
    } catch {
      return referer.trim();
    }
  }

  // 3. Origin header (parse host/domain)
  const origin = headers.get('origin');
  if (origin) {
    try {
      const url = new URL(origin);
      return url.hostname;
    } catch {
      return origin.trim();
    }
  }

  // 4. Host / Forwarded-Host headers
  const host = headers.get('x-forwarded-host') || headers.get('host');
  if (host) {
    return host.split(':')[0].trim();
  }

  return null;
}
